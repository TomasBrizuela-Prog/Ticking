package com.ticking.events;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.ticking.PurchaseFlowTest;
import com.ticking.auth.domain.Role;
import com.ticking.auth.domain.User;
import com.ticking.orders.domain.RefundQueue;
import com.ticking.payments.api.PaymentGateway;
import com.ticking.payments.api.PaymentUpdates;
import com.ticking.ticketing.domain.TicketTransfers;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** What happens to an event once people have bought: cancelling, moving, editing and passing on. */
class EventOperationsTests extends PurchaseFlowTest {

    @Autowired
    private RefundQueue refundQueue;

    @Autowired
    private TicketTransfers transfers;

    @Autowired
    private com.ticking.orders.domain.CancelledSales cancelledSales;

    @Autowired
    private PaymentUpdates updates;

    @Test
    void cancellingAPerformanceRefundsEveryOrderOnceAndInvalidatesTheTickets() throws Exception {
        Session buyer = buyer();
        JsonNode first = bought(buyer, seat(1), seat(2));
        JsonNode second = bought(buyer(), seat(3));
        String code = tickets(buyer).get(0).get("token").asText();
        Session organizer = signIn(admin);

        JsonNode impact = read(authorized(
                get("/api/producer/events/{id}/impact", eventId).param("performanceId", performanceId.toString()),
                organizer));
        assertThat(impact.get("orders").asInt()).isEqualTo(2);
        assertThat(impact.get("tickets").asInt()).isEqualTo(3);
        assertThat(impact.get("amount").asLong()).isEqualTo(3 * FINAL_PRICE);

        cancel(organizer, performanceId, 204);
        cancel(organizer, performanceId, 204);
        refundQueue.run();
        refundQueue.run();

        assertThat(statusOf(buyer, first)).isEqualTo("refunded");
        assertThat(emails(first, "CANCELLATION")).isEqualTo(1);
        assertThat(emails(first, "REFUND")).isEqualTo(1);
        assertThat(emails(second, "REFUND")).isEqualTo(1);
        assertThat(tickets(buyer)).isEmpty();
        assertThat(scan(organizer, eventId, code)).isEqualTo("invalid");
        assertThat(audits("ORDER_REFUNDED", first)).isEqualTo(1);
        JsonNode shown = read(get("/api/events/{id}", eventId));
        assertThat(shown.get("cancelled").asBoolean()).isFalse();
        assertThat(shown.get("performances").get(0).get("cancelled").asBoolean()).isTrue();
    }

    @Test
    void aCancelledEventStaysVisibleAsCancelledAndSellsNothing() throws Exception {
        Session organizer = signIn(admin);

        cancel(organizer, null, 204);

        JsonNode shown = read(get("/api/events/{id}", eventId));
        assertThat(shown.get("cancelled").asBoolean()).isTrue();
        assertThat(tryToHold(buyer(), seat(1))).isEqualTo(404);
        assertThat(read(get("/api/events").param("size", "50")).get("items").findValuesAsText("id"))
                .doesNotContain(eventId.toString());
    }

    @Test
    void aCancelledPerformanceTakesNoNewHoldsWhileTheOthersKeepSelling() throws Exception {
        cancel(signIn(admin), performanceId, 204);
        Session buyer = buyer();

        int onTheCancelled = mockMvc.perform(authorized(
                        json(post("/api/holds"), holdOf(performanceId, "late-" + UUID.randomUUID(), seat(1))), buyer))
                .andReturn()
                .getResponse()
                .getStatus();
        int onTheOther = mockMvc.perform(authorized(
                        json(post("/api/holds"), holdOf(laterPerformanceId, "later-" + UUID.randomUUID(), seat(1))),
                        buyer))
                .andReturn()
                .getResponse()
                .getStatus();

        assertThat(onTheCancelled).isBetween(400, 499);
        assertThat(onTheOther).isEqualTo(200);
    }

    @Test
    void aHoldMadeBeforeTheCancellationCannotBecomeAnOrderOrBePaid() throws Exception {
        Session buyer = buyer();
        JsonNode held = hold(buyer, seat(1));

        cancel(signIn(admin), performanceId, 204);

        int ordered = mockMvc.perform(authorized(
                        json(post("/api/orders"), Map.of("holdId", held.get("id").asText())), buyer))
                .andReturn()
                .getResponse()
                .getStatus();
        assertThat(ordered).isBetween(400, 499);
    }

    @Test
    void aSaleThatTheCancellationMissedIsSweptIntoTheRefundQueueExactlyOnce() throws Exception {
        Session buyer = buyer();
        JsonNode paid = bought(buyer, seat(1));
        Session waiting = buyer();
        JsonNode inProcess = order(waiting, hold(waiting, seat(2)));
        read(authorized(
                json(
                        post("/api/orders/{id}/payment", inProcess.get("id").asText()),
                        Map.of("buyerEmail", "buyer@example.com", "simulatedOutcome", "pending")),
                waiting));
        // The cancellation committed, but its list of orders did not include these two: they were
        // approved in the meantime. Only the mark of the performance exists.
        jdbc.sql("insert into cancelled_performances (performance_id) values (?)").param(performanceId).update();
        assertThat(refundTasks(paid) + refundTasks(inProcess)).isZero();

        int first = cancelledSales.sweep();
        int second = cancelledSales.sweep();

        assertThat(first).isEqualTo(2);
        assertThat(second).isZero();
        assertThat(refundTasks(paid)).isEqualTo(1);
        assertThat(refundTasks(inProcess)).isEqualTo(1);
        assertThat(emails(paid, "CANCELLATION")).isEqualTo(1);
        refundQueue.run();
        assertThat(statusOf(buyer, paid)).isEqualTo("refunded");
        assertThat(tickets(buyer)).isEmpty();
    }

    @Test
    void aProducerOnlyCancelsTheirOwnEvents() throws Exception {
        cancel(signIn(createUser(Role.PRODUCER)), performanceId, 403);
        cancel(signIn(producer()), performanceId, 204);
    }

    @Test
    void aPaymentApprovedAfterTheCancellationGoesBack() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        read(authorized(
                json(
                        post("/api/orders/{id}/payment", order.get("id").asText()),
                        Map.of("buyerEmail", "buyer@example.com", "simulatedOutcome", "pending")),
                buyer));

        cancel(signIn(admin), performanceId, 204);
        refundQueue.run();
        // The provider approves it once the performance is already gone.
        updates.apply(new PaymentGateway.Payment(
                "sim-" + order.get("id").asText(),
                UUID.fromString(order.get("id").asText()),
                PaymentGateway.Status.APPROVED,
                "accredited",
                FINAL_PRICE,
                null));
        updates.settle(UUID.fromString(order.get("id").asText()));

        assertThat(statusOf(buyer, order)).isEqualTo("refunded");
        assertThat(tickets(buyer)).isEmpty();
        assertThat(emails(order, "TICKETS")).isZero();
    }

    @Test
    void reschedulingKeepsTheTicketsAndOffersARefundForAWhile() throws Exception {
        Session buyer = buyer();
        JsonNode order = bought(buyer, seat(1));
        Session other = buyer();
        JsonNode kept = bought(other, seat(2));

        reschedule(signIn(admin), "2027-06-10", 204);

        assertThat(tickets(buyer).get(0).get("startsAt").asText()).startsWith("2027-06-11T00:00");
        assertThat(emails(order, "RESCHEDULE")).isEqualTo(1);
        JsonNode mine = read(authorized(get("/api/orders/{id}", order.get("id").asText()), buyer));
        assertThat(mine.get("refundableUntil").isNull()).isFalse();

        requestRefund(buyer, order, 200);
        requestRefund(buyer, order, 200);
        assertThat(statusOf(buyer, order)).isEqualTo("refunded");
        assertThat(emails(order, "REFUND")).isEqualTo(1);
        assertThat(tickets(buyer)).isEmpty();
        requestRefund(buyer, kept, 404);

        jdbc.sql("update orders set refund_until = now() - interval '1 minute' where id = cast(? as uuid)")
                .param(kept.get("id").asText())
                .update();
        requestRefund(other, kept, 409);
    }

    @Test
    void anOrderThatWasNotRescheduledCannotBeRefundedByTheBuyer() throws Exception {
        Session buyer = buyer();

        requestRefund(buyer, bought(buyer, seat(1)), 409);
    }

    @Test
    void afterSalesOnlyWhatDoesNotTouchBuyersChanges() throws Exception {
        bought(buyer(), seat(1));
        Session organizer = signIn(admin);
        JsonNode draft = read(authorized(get("/api/producer/events/{id}", eventId), organizer));

        JsonNode locks = read(authorized(get("/api/producer/events/{id}/locks", eventId), organizer));
        assertThat(locks.get("venue").asBoolean()).isTrue();
        assertThat(locks.get("zoneIds").toString()).contains("stand").doesNotContain("field");

        save(organizer, draft, Map.of("venueId", "another-venue"), 409);
        save(organizer, draft, Map.of("prices", prices(2_000_000, 1_000_000)), 409);
        save(organizer, draft, Map.of("prices", List.of(Map.of("zoneId", "field", "basePrice", 1_000_000))), 409);
        // Nobody has bought in the field yet: its price is free to change.
        save(organizer, draft, Map.of("prices", prices(1_000_000, 2_000_000)), 200);
        save(organizer, draft, Map.of("description", "New words", "purchaseLimit", 4), 200);
    }

    @Test
    void aVenueWithSalesCanGrowButNotLosePlaces() throws Exception {
        bought(buyer(), seat(8));
        Session organizer = signIn(admin);

        saveVenue(organizer, 1, 409);
        saveVenue(organizer, 500, 200);
    }

    @Test
    void anAccountBuysUpToTheLimitOfEachPerformance() throws Exception {
        jdbc.sql("update events set purchase_limit = 3 where id = ?").param(eventId).update();
        Session buyer = buyer();
        bought(buyer, seat(1), seat(2));

        mockMvc.perform(authorized(
                        json(post("/api/holds"), holdOf(UUID.randomUUID().toString(), seat(3), seat(4))), buyer))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PURCHASE_LIMIT"));
        assertThat(tryToHold(buyer, seat(3))).isEqualTo(200);
        // Replacing the hold does not add to what was held.
        assertThat(tryToHold(buyer, seat(4))).isEqualTo(200);
        assertThat(tryToHold(buyer(), seat(5), seat(6), seat(7))).isEqualTo(200);
    }

    @Test
    void theLimitHoldsUnderConcurrentRequests() throws Exception {
        jdbc.sql("update events set purchase_limit = 2 where id = ?").param(eventId).update();
        Session buyer = buyer();
        bought(buyer, seat(1));

        List<Integer> tooMany = together(6, index -> tryToHold(buyer, seat(2 + index % 3), seat(5 + index % 3)));
        assertThat(tooMany).containsOnly(409);

        together(6, index -> tryToHold(buyer, seat(2 + index)));
        assertThat(jdbc.sql("""
                        select count(*) from seat_claims c join holds h on h.id = c.hold_id
                        where h.event_id = ? and h.status in ('ACTIVE', 'SOLD')
                        """)
                        .param(eventId)
                        .query(Integer.class)
                        .single())
                .isEqualTo(2);
    }

    @Test
    void transferringATicketReplacesItsCode() throws Exception {
        Session buyer = buyer();
        JsonNode order = bought(buyer, seat(1));
        User friend = createUser();
        JsonNode ticket = tickets(buyer).get(0);
        String oldCode = ticket.get("token").asText();

        assertThat(transfer(buyer, ticket, friend.getEmail(), 200)).isEqualTo("completed");
        assertThat(transfer(buyer, ticket, friend.getEmail(), 200)).isEqualTo("completed");

        assertThat(tickets(buyer)).isEmpty();
        JsonNode received = tickets(signIn(friend));
        assertThat(received).hasSize(1);
        String newCode = received.get(0).get("token").asText();
        Session door = signIn(admin);
        assertThat(scan(door, eventId, oldCode)).isEqualTo("invalid");
        assertThat(scan(door, eventId, newCode)).isEqualTo("valid");
        assertThat(emails(order, "TRANSFER_SENT")).isEqualTo(1);
        assertThat(emails(order, "TRANSFER_RECEIVED")).isEqualTo(1);
        assertThat(jdbc.sql("select count(*) from ticket_transfers where ticket_id = cast(? as uuid)")
                        .param(ticket.get("id").asText())
                        .query(Integer.class)
                        .single())
                .isEqualTo(1);
    }

    @Test
    void whoWasPassedATicketIsToldAboutTheCancellation() throws Exception {
        Session buyer = buyer();
        JsonNode order = bought(buyer, seat(1), seat(2));
        User friend = createUser();
        transfer(buyer, tickets(buyer).get(0), friend.getEmail(), 200);

        cancel(signIn(admin), performanceId, 204);

        assertThat(emails(order, "CANCELLATION")).isEqualTo(1);
        assertThat(jdbc.sql("select recipient from email_outbox where kind = 'HOLDER_CANCEL' and order_id = cast(? as uuid)")
                        .param(order.get("id").asText())
                        .query(String.class)
                        .list())
                .containsExactly(friend.getEmail());
    }

    @Test
    void aTransferWaitsForItsRecipientToHaveAnAccount() throws Exception {
        Session buyer = buyer();
        JsonNode order = bought(buyer, seat(1));
        JsonNode ticket = tickets(buyer).get(0);
        String email = "later-" + UUID.randomUUID() + "@example.com";

        assertThat(transfer(buyer, ticket, email, 200)).isEqualTo("pending");
        assertThat(tickets(buyer).get(0).get("pendingTransferTo").asText()).isEqualTo(email);
        assertThat(emails(order, "TRANSFER_INVITE")).isEqualTo(1);
        transfer(buyer, ticket, "other@example.com", 409);

        // Registering is not enough: the address has to be verified.
        mockMvc.perform(json(
                        post("/api/auth/register"),
                        Map.of("email", email, "password", PASSWORD, "displayName", "Later")))
                .andExpect(status().isCreated());
        transfers.claimPending();
        assertThat(tickets(buyer)).hasSize(1);

        jdbc.sql("update users set email_verified_at = now() where email = ?").param(email).update();
        transfers.claimPending();

        assertThat(tickets(buyer)).isEmpty();
        assertThat(emails(order, "TRANSFER_RECEIVED")).isEqualTo(1);
    }

    @Test
    void someTicketsCannotBeTransferred() throws Exception {
        Session buyer = buyer();
        bought(buyer, seat(1), seat(2));
        String friend = createUser().getEmail();
        JsonNode tickets = tickets(buyer);

        transfer(buyer(), tickets.get(0), friend, 404);

        jdbc.sql("update tickets set starts_at = now() - interval '1 minute' where id = cast(? as uuid)")
                .param(tickets.get(0).get("id").asText())
                .update();
        transfer(buyer, tickets.get(0), friend, 409);

        cancel(signIn(admin), performanceId, 204);
        transfer(buyer, tickets.get(1), friend, 409);
    }

    @Test
    void theAuditLogSaysWhoDidWhatAndOnlyAdminsReadIt() throws Exception {
        cancel(signIn(admin), performanceId, 204);

        JsonNode log = read(authorized(
                get("/api/admin/audit")
                        .param("action", "PERFORMANCE_CANCELLED")
                        .param("actor", admin.getEmail())
                        .param("subject", performanceId.toString()),
                signIn(admin)));

        assertThat(log.get("total").asInt()).isEqualTo(1);
        assertThat(log.get("items").get(0).get("actorEmail").asText()).isEqualTo(admin.getEmail());
        mockMvc.perform(authorized(get("/api/admin/audit"), signIn(createUser(Role.PRODUCER))))
                .andExpect(status().isForbidden());
    }

    private User producer() {
        User producer = createUser(Role.PRODUCER);
        organizations.addMember(
                jdbc.sql("select organization_id from events where id = ?").param(eventId).query(UUID.class).single(),
                producer.getId());
        return producer;
    }

    private JsonNode bought(Session buyer, String... seats) throws Exception {
        return pay(buyer, order(buyer, hold(buyer, seats)), false);
    }

    private JsonNode tickets(Session session) throws Exception {
        return read(authorized(get("/api/tickets/mine"), session));
    }

    private String statusOf(Session buyer, JsonNode order) throws Exception {
        return read(authorized(get("/api/orders/{id}", order.get("id").asText()), buyer))
                .get("status")
                .asText();
    }

    private int emails(JsonNode order, String kind) {
        return jdbc.sql("select count(*) from email_outbox where order_id = cast(? as uuid) and kind = ?")
                .params(order.get("id").asText(), kind)
                .query(Integer.class)
                .single();
    }

    private int refundTasks(JsonNode order) {
        return jdbc.sql("select count(*) from refund_tasks where order_id = cast(? as uuid)")
                .params(order.get("id").asText())
                .query(Integer.class)
                .single();
    }

    private int audits(String action, JsonNode subject) {
        return jdbc.sql("select count(*) from audit_log where action = ? and subject_id = ?")
                .params(action, subject.get("id").asText())
                .query(Integer.class)
                .single();
    }

    private void cancel(Session session, UUID performance, int expected) throws Exception {
        Map<String, Object> body = performance == null ? Map.of() : Map.of("performanceId", performance);
        mockMvc.perform(authorized(json(post("/api/producer/events/{id}/cancellation", eventId), body), session))
                .andExpect(status().is(expected));
    }

    private void reschedule(Session session, String date, int expected) throws Exception {
        mockMvc.perform(authorized(
                        json(
                                post(
                                        "/api/producer/events/{id}/performances/{performance}/reschedule",
                                        eventId,
                                        performanceId),
                                Map.of("date", date, "time", "21:00")),
                        session))
                .andExpect(status().is(expected));
    }

    private void requestRefund(Session buyer, JsonNode order, int expected) throws Exception {
        mockMvc.perform(authorized(post("/api/orders/{id}/refund-request", order.get("id").asText()), buyer))
                .andExpect(status().is(expected));
    }

    private String transfer(Session session, JsonNode ticket, String email, int expected) throws Exception {
        String body = mockMvc.perform(authorized(
                        json(post("/api/tickets/{id}/transfer", ticket.get("id").asText()), Map.of("email", email)),
                        session))
                .andExpect(status().is(expected))
                .andReturn()
                .getResponse()
                .getContentAsString();
        return expected == 200 ? objectMapper.readTree(body).get("status").asText() : null;
    }

    private static List<Map<String, Object>> prices(long stand, long field) {
        return List.of(Map.of("zoneId", "stand", "basePrice", stand), Map.of("zoneId", "field", "basePrice", field));
    }

    private void save(Session session, JsonNode draft, Map<String, Object> changes, int expected) throws Exception {
        Map<String, Object> body = objectMapper.convertValue(
                draft, objectMapper.getTypeFactory().constructMapType(Map.class, String.class, Object.class));
        body.putAll(changes);
        mockMvc.perform(authorized(json(put("/api/producer/events/{id}", eventId), body), session))
                .andExpect(status().is(expected));
    }

    @SuppressWarnings("unchecked")
    private void saveVenue(Session session, int standingCapacity, int expected) throws Exception {
        Map<String, Object> venue = objectMapper.convertValue(
                venue(), objectMapper.getTypeFactory().constructMapType(Map.class, String.class, Object.class));
        Map<String, Object> spec = (Map<String, Object>) venue.get("spec");
        // Shrinking the numbered sector takes seat 8 away; growing the field takes nothing.
        if (standingCapacity == 1) {
            ((List<Map<String, Object>>) spec.get("sectors")).get(0).put("arcs", List.of(List.of(0, 30)));
        } else {
            ((Map<String, Object>) spec.get("field")).put("capacity", standingCapacity);
        }
        mockMvc.perform(authorized(json(put("/api/admin/venues/{id}", venueId), venue), session))
                .andExpect(status().is(expected));
    }

    private interface Attempt {
        int run(int index) throws Exception;
    }

    private static List<Integer> together(int times, Attempt attempt) {
        CountDownLatch start = new CountDownLatch(1);
        try (ExecutorService pool = Executors.newFixedThreadPool(times)) {
            List<CompletableFuture<Integer>> results = new ArrayList<>();
            for (int index = 0; index < times; index++) {
                int number = index;
                results.add(CompletableFuture.supplyAsync(
                        () -> {
                            try {
                                start.await();
                                return attempt.run(number);
                            } catch (Exception failure) {
                                throw new IllegalStateException(failure);
                            }
                        },
                        pool));
            }
            start.countDown();
            return results.stream().map(CompletableFuture::join).toList();
        }
    }
}
