package com.ticking.reservations;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.ticking.ApiTest;
import com.ticking.auth.domain.OrganizationStore;
import com.ticking.auth.domain.Role;
import com.ticking.auth.domain.User;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** From choosing seats to walking through the door. */
class PurchaseTests extends ApiTest {

    private static final long FINAL_PRICE = 1_100_000;
    private static final int STANDING_CAPACITY = 3;

    @Autowired
    private OrganizationStore organizations;

    @Autowired
    private JdbcClient jdbc;

    private final String venueId = "arena-" + UUID.randomUUID();
    private User admin;
    private UUID eventId;

    @BeforeEach
    void publishAnEvent() throws Exception {
        admin = createUser(Role.ADMIN);
        UUID organization = UUID.randomUUID();
        organizations.createOrganization(organization, "Organization " + organization);
        Session session = signIn(admin);
        mockMvc.perform(authorized(json(put("/api/admin/venues/{id}", venueId), venue()), session))
                .andExpect(status().isOk());
        eventId = publish(session, organization);
    }

    /** A small bowl: one numbered sector and a standing field. */
    private static Map<String, Object> venue() {
        return Map.of(
                "city", "Córdoba",
                "spec", Map.of(
                        "name", "Test Arena",
                        "generator", "bowl",
                        "zones", List.of(Map.of("id", "stand", "name", "Stand"), Map.of("id", "field", "name", "Field")),
                        "stage", Map.of("gap", List.of(150, 210)),
                        "aisles", Map.of("everyDegrees", 360, "widthDegrees", 0),
                        "tiers", List.of(Map.of("seatSlots", 36)),
                        "sectors", List.of(Map.of(
                                "id", "north", "name", "North stand", "zoneId", "stand", "gate", "B",
                                "tiers", List.of(0), "arcs", List.of(List.of(0, 100)), "firstRow", 1)),
                        "field", Map.of(
                                "sectorId", "pitch", "name", "Pitch", "zoneId", "field", "gate", "A",
                                "capacity", STANDING_CAPACITY)));
    }

    private UUID publish(Session session, UUID organization) throws Exception {
        UUID id = UUID.randomUUID();
        Map<String, Object> draft = Map.of(
                "organizationId", organization,
                "name", "Sold show",
                "category", "recitales",
                "description", "",
                "performances", List.of(Map.of("date", "2027-05-01", "time", "21:00")),
                "venueId", venueId,
                "prices", List.of(
                        Map.of("zoneId", "stand", "basePrice", 1_000_000),
                        Map.of("zoneId", "field", "basePrice", 1_000_000)),
                "status", "published");
        mockMvc.perform(authorized(json(put("/api/producer/events/{id}", id), draft), session))
                .andExpect(status().isOk());
        return id;
    }

    private String seat(int number) {
        return venueId + ":north:1:" + number;
    }

    private String standing(int place) {
        return venueId + ":pitch:standing:" + place;
    }

    private Map<String, Object> holdOf(String key, String... seatIds) {
        return Map.of("eventId", eventId, "seatIds", List.of(seatIds), "idempotencyKey", key);
    }

    private JsonNode hold(Session buyer, String... seatIds) throws Exception {
        return read(authorized(json(post("/api/holds"), holdOf(UUID.randomUUID().toString(), seatIds)), buyer));
    }

    private int tryToHold(Session buyer, String... seatIds) throws Exception {
        return mockMvc.perform(
                        authorized(json(post("/api/holds"), holdOf(UUID.randomUUID().toString(), seatIds)), buyer))
                .andReturn()
                .getResponse()
                .getStatus();
    }

    private JsonNode order(Session buyer, JsonNode hold) throws Exception {
        return read(authorized(json(post("/api/orders"), Map.of("holdId", hold.get("id").asText())), buyer));
    }

    private JsonNode pay(Session buyer, JsonNode order, boolean reject) throws Exception {
        return read(authorized(
                json(
                        post("/api/orders/{id}/payment", order.get("id").asText()),
                        Map.of("buyerEmail", "buyer@example.com", "simulateRejection", reject)),
                buyer));
    }

    private JsonNode read(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request)
            throws Exception {
        String body = mockMvc.perform(request)
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return objectMapper.readTree(body);
    }

    private Session buyer() throws Exception {
        return signIn(createUser());
    }

    @Test
    void aBuyerHoldsPaysAndGetsTickets() throws Exception {
        Session buyer = buyer();

        JsonNode hold = hold(buyer, seat(1), seat(2));
        assertThat(hold.get("total").asLong()).isEqualTo(2 * FINAL_PRICE);

        JsonNode paid = pay(buyer, order(buyer, hold), false);
        assertThat(paid.get("status").asText()).isEqualTo("paid");
        assertThat(paid.get("total").asLong()).isEqualTo(2 * FINAL_PRICE);
        assertThat(paid.get("serviceFee").asLong()).isEqualTo(200_000);

        JsonNode tickets = read(authorized(get("/api/tickets/mine"), buyer));
        assertThat(tickets).hasSize(2);
        assertThat(tickets.get(0).get("token").asText()).startsWith("TKG1.");
        mockMvc.perform(get("/api/events/{id}/inventory", eventId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.soldSeatIds.length()").value(2));
    }

    @Test
    void aHeldSeatCannotBeTakenByAnyoneElse() throws Exception {
        hold(buyer(), seat(1));

        assertThat(tryToHold(buyer(), seat(1))).isEqualTo(409);
    }

    @Test
    void simultaneousBuyersOfOneSeatGetExactlyOneHold() throws Exception {
        int buyers = 12;
        List<Session> sessions = new ArrayList<>();
        for (int i = 0; i < buyers; i++) {
            sessions.add(buyer());
        }
        CountDownLatch start = new CountDownLatch(1);
        List<Integer> statuses = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(buyers)) {
            List<Future<Integer>> attempts = sessions.stream()
                    .map(session -> pool.submit(() -> {
                        start.await();
                        return tryToHold(session, seat(5), seat(6));
                    }))
                    .toList();
            start.countDown();
            for (Future<Integer> attempt : attempts) {
                statuses.add(attempt.get());
            }
        }

        assertThat(statuses).filteredOn(code -> code == 200).hasSize(1);
        assertThat(statuses).filteredOn(code -> code == 409).hasSize(buyers - 1);
    }

    @Test
    void aHoldIsAllOrNothing() throws Exception {
        hold(buyer(), seat(2));
        Session other = buyer();

        assertThat(tryToHold(other, seat(1), seat(2))).isEqualTo(409);

        // The first seat was not kept by the failed attempt.
        assertThat(tryToHold(buyer(), seat(1))).isEqualTo(200);
    }

    @Test
    void repeatingARequestReturnsTheSameHoldAndOrder() throws Exception {
        Session buyer = buyer();
        Map<String, Object> request = holdOf("same-key", seat(1));

        JsonNode first = read(authorized(json(post("/api/holds"), request), buyer));
        JsonNode second = read(authorized(json(post("/api/holds"), request), buyer));

        assertThat(second.get("id")).isEqualTo(first.get("id"));
        assertThat(order(buyer, second).get("id")).isEqualTo(order(buyer, first).get("id"));
    }

    @Test
    void aNewSelectionReplacesThePreviousHold() throws Exception {
        Session buyer = buyer();
        hold(buyer, seat(1));

        JsonNode second = hold(buyer, seat(2));

        read(authorized(get("/api/holds/active").param("eventId", eventId.toString()), buyer));
        assertThat(tryToHold(buyer(), seat(1))).isEqualTo(200);
        assertThat(tryToHold(buyer(), seat(2))).isEqualTo(409);
        assertThat(second.get("seats")).hasSize(1);
    }

    @Test
    void releasingAHoldFreesItsSeats() throws Exception {
        Session buyer = buyer();
        JsonNode hold = hold(buyer, seat(1));

        mockMvc.perform(authorized(delete("/api/holds/{id}", hold.get("id").asText()), buyer))
                .andExpect(status().isNoContent());

        assertThat(tryToHold(buyer(), seat(1))).isEqualTo(200);
    }

    @Test
    void nobodyCanReleaseSomeoneElsesHold() throws Exception {
        JsonNode hold = hold(buyer(), seat(1));

        mockMvc.perform(authorized(delete("/api/holds/{id}", hold.get("id").asText()), buyer()))
                .andExpect(status().isNoContent());

        assertThat(tryToHold(buyer(), seat(1))).isEqualTo(409);
    }

    @Test
    void anExpiredHoldFreesItsSeatsAndCannotBePaid() throws Exception {
        Session slow = buyer();
        JsonNode hold = hold(slow, seat(1));
        JsonNode order = order(slow, hold);
        jdbc.sql("update holds set expires_at = now() - interval '1 second' where id = cast(? as uuid)")
                .param(hold.get("id").asText())
                .update();

        assertThat(tryToHold(buyer(), seat(1))).isEqualTo(200);
        mockMvc.perform(authorized(
                        json(
                                post("/api/orders/{id}/payment", order.get("id").asText()),
                                Map.of("buyerEmail", "buyer@example.com")),
                        slow))
                .andExpect(status().isGone());
    }

    @Test
    void aRejectedPaymentCanBeRetriedAndPayingTwiceIssuesOneTicket() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));

        assertThat(pay(buyer, order, true).get("status").asText()).isEqualTo("rejected");
        assertThat(read(authorized(get("/api/tickets/mine"), buyer))).isEmpty();

        pay(buyer, order, false);
        pay(buyer, order, false);

        assertThat(read(authorized(get("/api/tickets/mine"), buyer))).hasSize(1);
        assertThat(read(authorized(get("/api/orders/mine"), buyer))).hasSize(1);
    }

    @Test
    void anOrderIsPrivate() throws Exception {
        Session owner = buyer();
        JsonNode order = order(owner, hold(owner, seat(1)));

        mockMvc.perform(authorized(get("/api/orders/{id}", order.get("id").asText()), buyer()))
                .andExpect(status().isNotFound());
    }

    @Test
    void buyingNeedsASession() throws Exception {
        mockMvc.perform(json(post("/api/holds"), holdOf("key", seat(1))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void standingPlacesNeverExceedTheCapacity() throws Exception {
        // Both ask for "places 1 and 2": the server hands out different ones.
        hold(buyer(), standing(1), standing(2));
        assertThat(tryToHold(buyer(), standing(1), standing(2))).isEqualTo(409);
        assertThat(tryToHold(buyer(), standing(1))).isEqualTo(200);

        mockMvc.perform(get("/api/events/{id}/inventory", eventId))
                .andExpect(jsonPath("$.standing[0].remaining").value(0));
    }

    @Test
    void unknownSeatsAreRefused() throws Exception {
        assertThat(tryToHold(buyer(), venueId + ":north:99:1")).isEqualTo(409);
    }

    @Test
    void aTicketOpensTheDoorOnce() throws Exception {
        Session buyer = buyer();
        pay(buyer, order(buyer, hold(buyer, seat(1))), false);
        String token = read(authorized(get("/api/tickets/mine"), buyer)).get(0).get("token").asText();
        Session door = signIn(admin);

        assertThat(scan(door, eventId, token)).isEqualTo("valid");
        assertThat(scan(door, eventId, token)).isEqualTo("used");
        assertThat(scan(door, UUID.randomUUID(), token)).isEqualTo("wrongEvent");
        assertThat(scan(door, eventId, token.substring(0, token.length() - 2) + "xx")).isEqualTo("invalid");
    }

    @Test
    void onlyAssignedStaffCanValidate() throws Exception {
        mockMvc.perform(authorized(
                        json(post("/api/staff/events/{id}/validations", eventId), Map.of("code", "anything")),
                        signIn(createUser(Role.STAFF))))
                .andExpect(status().isForbidden());
    }

    @Test
    void aRefundPutsTheSeatBackOnSaleAndVoidsTheTicket() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        pay(buyer, order, false);
        String token = read(authorized(get("/api/tickets/mine"), buyer)).get(0).get("token").asText();
        Session office = signIn(admin);

        refund(office, order, 200);
        refund(office, order, 200);

        assertThat(read(authorized(get("/api/tickets/mine"), buyer))).isEmpty();
        assertThat(scan(office, eventId, token)).isEqualTo("invalid");
        // Someone else can buy that seat now.
        Session next = buyer();
        assertThat(pay(next, order(next, hold(next, seat(1))), false).get("status").asText()).isEqualTo("paid");
    }

    @Test
    void anOrderWithAUsedTicketCannotBeRefunded() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        pay(buyer, order, false);
        Session office = signIn(admin);
        scan(office, eventId, read(authorized(get("/api/tickets/mine"), buyer)).get(0).get("token").asText());

        refund(office, order, 409);

        assertThat(read(authorized(get("/api/tickets/mine"), buyer))).hasSize(1);
    }

    @Test
    void buyersCannotRefundNorReadSales() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        pay(buyer, order, false);

        refund(buyer, order, 403);
        mockMvc.perform(authorized(get("/api/admin/sales"), buyer)).andExpect(status().isForbidden());
        mockMvc.perform(authorized(get("/api/producer/orders"), buyer)).andExpect(status().isForbidden());
    }

    @Test
    void salesCountWhatWasPaid() throws Exception {
        Session buyer = buyer();
        pay(buyer, order(buyer, hold(buyer, seat(1), seat(2), standing(1))), false);

        JsonNode report = read(authorized(get("/api/admin/sales"), signIn(admin)));

        JsonNode mine = null;
        for (JsonNode event : report.get("events")) {
            if (event.get("eventId").asText().equals(eventId.toString())) {
                mine = event;
            }
        }
        assertThat(mine).isNotNull();
        assertThat(mine.get("sold").asInt()).isEqualTo(3);
        assertThat(mine.get("revenue").asLong()).isEqualTo(3 * FINAL_PRICE);
        assertThat(mine.get("net").asLong()).isEqualTo(3_000_000);
        assertThat(report.get("days")).hasSize(7);
    }

    @Test
    void aProducerOnlySeesTheOrdersOfTheirOwnEvents() throws Exception {
        Session buyer = buyer();
        pay(buyer, order(buyer, hold(buyer, seat(1))), false);
        User outsider = createUser(Role.PRODUCER);
        UUID other = UUID.randomUUID();
        organizations.createOrganization(other, "Organization " + other);
        organizations.addMember(other, outsider.getId());

        assertThat(read(authorized(get("/api/producer/orders"), signIn(outsider)))).isEmpty();
    }

    private void refund(Session session, JsonNode order, int expected) throws Exception {
        mockMvc.perform(authorized(post("/api/admin/orders/{id}/refund", order.get("id").asText()), session))
                .andExpect(status().is(expected));
    }

    private String scan(Session staff, UUID event, String code) throws Exception {
        return read(authorized(json(post("/api/staff/events/{id}/validations", event), Map.of("code", code)), staff))
                .get("outcome")
                .asText();
    }
}
