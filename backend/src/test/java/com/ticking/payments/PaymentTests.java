package com.ticking.payments;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.ticking.PurchaseFlowTest;
import com.ticking.orders.domain.PaymentReconciliation;
import com.ticking.payments.api.PaymentGateway;
import com.ticking.payments.api.PaymentGateway.Status;
import com.ticking.payments.api.PaymentUpdates;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;

/** Everything a payment can do to an order, with a provider the test controls. */
@Import(PaymentTests.FakeProvider.class)
@TestPropertySource(properties = "ticking.payments.gateway=fake")
class PaymentTests extends PurchaseFlowTest {

    private static final String SECRET = "test-webhook-secret";

    @TestConfiguration
    static class FakeProvider {
        @Bean
        FakeGateway fakeGateway() {
            return new FakeGateway();
        }
    }

    @Autowired
    private FakeGateway gateway;

    @Autowired
    private PaymentReconciliation reconciliation;

    @Autowired
    private PaymentUpdates updates;

    @BeforeEach
    void behaveAgain() {
        gateway.reset();
    }

    @Test
    void anApprovedPaymentIssuesTheTicketsAndTheEmail() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1), seat(2)));

        JsonNode paid = pay(buyer, order);

        assertThat(paid.get("status").asText()).isEqualTo("paid");
        assertThat(paid.get("amount").decimalValue()).isEqualByComparingTo("22000.00");
        assertThat(tickets(buyer)).hasSize(2);
        assertThat(emails(order, "TICKETS")).isEqualTo(1);
    }

    @Test
    void payingTwiceCreatesOnePayment() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        gateway.answer = Status.PENDING;

        pay(buyer, order);
        pay(buyer, order);

        assertThat(gateway.findByOrder(null, id(order))).hasSize(1);
    }

    @Test
    void aPaymentInProcessKeepsTheSeatsAndTheBuyerCannotChangeThem() throws Exception {
        Session buyer = buyer();
        JsonNode hold = hold(buyer, seat(1));
        gateway.answer = Status.PENDING;

        JsonNode pending = pay(buyer, order(buyer, hold));

        assertThat(pending.get("status").asText()).isEqualTo("payment_pending");
        JsonNode kept = read(authorized(
                get("/api/holds/active").param("performanceId", performanceId.toString()), buyer));
        assertThat(kept.get("inPayment").asBoolean()).isTrue();
        assertThat(kept.get("expiresAt").asLong()).isGreaterThan(hold.get("expiresAt").asLong());
        mockMvc.perform(authorized(delete("/api/holds/{id}", hold.get("id").asText()), buyer))
                .andExpect(status().isConflict());
        assertThat(tryToHold(buyer, seat(2))).isEqualTo(409);
        assertThat(tryToHold(buyer(), seat(1))).isEqualTo(409);

        gateway.decide(id(pending), Status.APPROVED);
        JsonNode verified = read(authorized(post("/api/orders/{id}/verification", id(pending)), buyer));

        assertThat(verified.get("status").asText()).isEqualTo("paid");
        assertThat(tickets(buyer)).hasSize(1);
    }

    @Test
    void aPaymentRejectedRightAwayCanBeTriedAgain() throws Exception {
        Session buyer = buyer();
        JsonNode hold = hold(buyer, seat(1));
        gateway.answer = Status.REJECTED;
        JsonNode rejected = pay(buyer, order(buyer, hold));
        assertThat(rejected.get("status").asText()).isEqualTo("rejected");
        assertThat(tryToHold(buyer(), seat(1))).isEqualTo(409);

        gateway.answer = Status.APPROVED;
        JsonNode retry = order(buyer, hold);

        assertThat(retry.get("id")).isNotEqualTo(rejected.get("id"));
        assertThat(pay(buyer, retry).get("status").asText()).isEqualTo("paid");
    }

    @Test
    void aPaymentRejectedAfterBeingInProcessReleasesTheSeats() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        gateway.answer = Status.PENDING;
        pay(buyer, order);

        gateway.decide(id(order), Status.REJECTED);
        reconciliation.reconcile();

        assertThat(statusOf(buyer, order)).isEqualTo("rejected");
        assertThat(tryToHold(buyer(), seat(1))).isEqualTo(200);
    }

    @Test
    void aRefusedPaymentKeepsTheHold() throws Exception {
        Session buyer = buyer();
        JsonNode hold = hold(buyer, seat(1));
        gateway.refuse = true;

        JsonNode refused = pay(buyer, order(buyer, hold));

        assertThat(refused.get("status").asText()).isEqualTo("rejected");
        assertThat(order(buyer, hold).get("status").asText()).isEqualTo("pending");
    }

    @Test
    void reconciliationFindsAPaymentWhoseAnswerWasLost() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        gateway.loseAnswer = true;
        assertThat(pay(buyer, order).get("status").asText()).isEqualTo("payment_pending");

        reconciliation.reconcile();

        assertThat(statusOf(buyer, order)).isEqualTo("paid");
    }

    @Test
    void reconciliationGivesUpOnAPaymentThatWasNeverCreated() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        gateway.unreachable = true;
        pay(buyer, order);
        reconciliation.reconcile();
        assertThat(statusOf(buyer, order)).isEqualTo("payment_pending");

        startedAnHourAgo(order);
        gateway.unreachable = false;
        reconciliation.reconcile();

        assertThat(statusOf(buyer, order)).isEqualTo("rejected");
    }

    @Test
    void aPaymentInProcessForTooLongIsCancelledAndTheSeatsReleased() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        gateway.answer = Status.PENDING;
        pay(buyer, order);

        startedAnHourAgo(order);
        reconciliation.reconcile();

        assertThat(statusOf(buyer, order)).isEqualTo("rejected");
        assertThat(tryToHold(buyer(), seat(1))).isEqualTo(200);
    }

    @Test
    void theSameNotificationTwiceChangesThingsOnce() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        gateway.answer = Status.PENDING;
        pay(buyer, order);
        String payment = gateway.decide(id(order), Status.APPROVED);

        notify(payment);
        notify(payment);

        assertThat(statusOf(buyer, order)).isEqualTo("paid");
        assertThat(tickets(buyer)).hasSize(1);
        assertThat(emails(order, "TICKETS")).isEqualTo(1);
        assertThat(jdbc.sql("select count(*) from payment_notifications where payment_id = ?")
                        .param(payment)
                        .query(Integer.class)
                        .single())
                .isEqualTo(1);
    }

    @Test
    void theWebhookAndTheReconciliationCanRace() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        gateway.answer = Status.PENDING;
        pay(buyer, order);
        String payment = gateway.decide(id(order), Status.APPROVED);

        List<Callable<Void>> work = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            work.add(() -> {
                notify(payment);
                return null;
            });
            work.add(() -> {
                reconciliation.reconcile();
                return null;
            });
        }
        try (ExecutorService pool = Executors.newFixedThreadPool(work.size())) {
            for (Future<Void> done : pool.invokeAll(work)) {
                done.get();
            }
        }

        assertThat(statusOf(buyer, order)).isEqualTo("paid");
        assertThat(tickets(buyer)).hasSize(1);
        assertThat(emails(order, "TICKETS")).isEqualTo(1);
    }

    @Test
    void anOlderStatusArrivingLateChangesNothing() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        pay(buyer, order);
        String payment = gateway.of(id(order));
        long total = order.get("total").asLong();

        updates.apply(new PaymentGateway.Payment(payment, id(order), Status.PENDING, null, total, null));
        updates.apply(new PaymentGateway.Payment(payment, id(order), Status.REJECTED, null, total, null));

        assertThat(statusOf(buyer, order)).isEqualTo("paid");
        assertThat(tickets(buyer)).hasSize(1);
    }

    @Test
    void aPaymentOfAnotherAmountIsIgnored() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        gateway.answer = Status.PENDING;
        pay(buyer, order);

        updates.apply(new PaymentGateway.Payment(gateway.of(id(order)), id(order), Status.APPROVED, null, 100, null));

        assertThat(statusOf(buyer, order)).isEqualTo("payment_pending");
    }

    @Test
    void anApprovalAfterTheSeatsWereReleasedIsRefunded() throws Exception {
        Session slow = buyer();
        JsonNode hold = hold(slow, seat(1));
        JsonNode order = order(slow, hold);
        gateway.answer = Status.PENDING;
        pay(slow, order);
        jdbc.sql("update holds set expires_at = now() - interval '1 second' where id = cast(? as uuid)")
                .param(hold.get("id").asText())
                .update();
        Session quick = buyer();
        JsonNode taken = hold(quick, seat(1));

        String payment = gateway.decide(id(order), Status.APPROVED);
        notify(payment);
        notify(payment);

        assertThat(statusOf(slow, order)).isEqualTo("refunded");
        assertThat(gateway.refunded).containsOnlyOnce(payment);
        assertThat(tickets(slow)).isEmpty();
        assertThat(emails(order, "LATE_REFUND")).isEqualTo(1);
        assertThat(emails(order, "TICKETS")).isZero();
        gateway.answer = Status.APPROVED;
        assertThat(pay(quick, order(quick, taken)).get("status").asText()).isEqualTo("paid");
    }

    @Test
    void anAdminRefundGoesThroughTheProviderAndIsRetried() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        pay(buyer, order);
        gateway.refundsFail = true;

        refund(signIn(admin), order, 200);

        assertThat(statusOf(buyer, order)).isEqualTo("refund_pending");
        assertThat(tickets(buyer)).isEmpty();
        gateway.refundsFail = false;
        reconciliation.reconcile();
        assertThat(statusOf(buyer, order)).isEqualTo("refunded");
        assertThat(gateway.refunded).containsOnlyOnce(gateway.of(id(order)));
        assertThat(emails(order, "REFUND")).isEqualTo(1);
    }

    @Test
    void aRefundMadeAtTheProviderVoidsTheTickets() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        pay(buyer, order);

        notify(gateway.decide(id(order), Status.REFUNDED));

        assertThat(statusOf(buyer, order)).isEqualTo("refunded");
        assertThat(tickets(buyer)).isEmpty();
        assertThat(tryToHold(buyer(), seat(1))).isEqualTo(200);
    }

    @Test
    void anUnsignedOrBadlySignedNotificationIsRefused() throws Exception {
        mockMvc.perform(post("/api/payments/webhooks/mercadopago")
                        .param("data.id", "123")
                        .param("type", "payment"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/payments/webhooks/mercadopago")
                        .param("data.id", "123")
                        .param("type", "payment")
                        .header("x-request-id", "request")
                        .header("x-signature", signature("another-secret", "123", "request")))
                .andExpect(status().isUnauthorized());
        // A valid signature for one payment does not authorise another.
        mockMvc.perform(post("/api/payments/webhooks/mercadopago")
                        .param("data.id", "456")
                        .param("type", "payment")
                        .header("x-request-id", "request")
                        .header("x-signature", signature(SECRET, "123", "request")))
                .andExpect(status().isUnauthorized());
    }

    private void notify(String payment) throws Exception {
        String request = UUID.randomUUID().toString();
        mockMvc.perform(post("/api/payments/webhooks/mercadopago")
                        .param("data.id", payment)
                        .param("type", "payment")
                        .header("x-request-id", request)
                        .header("x-signature", signature(SECRET, payment, request)))
                .andExpect(status().isOk());
    }

    /** Signed the way Mercado Pago documents it. */
    private static String signature(String secret, String payment, String request) throws Exception {
        long sentAt = System.currentTimeMillis();
        String manifest = "id:" + payment + ";request-id:" + request + ";ts:" + sentAt + ";";
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        String hash = HexFormat.of().formatHex(mac.doFinal(manifest.getBytes(StandardCharsets.UTF_8)));
        return "ts=" + sentAt + ",v1=" + hash;
    }

    private JsonNode pay(Session buyer, JsonNode order) throws Exception {
        return pay(buyer, order, false);
    }

    private String statusOf(Session buyer, JsonNode order) throws Exception {
        return read(authorized(get("/api/orders/{id}", id(order)), buyer)).get("status").asText();
    }

    private JsonNode tickets(Session buyer) throws Exception {
        return read(authorized(get("/api/tickets/mine"), buyer));
    }

    private int emails(JsonNode order, String kind) {
        return jdbc.sql("select count(*) from email_outbox where order_id = ? and kind = ?")
                .params(id(order), kind)
                .query(Integer.class)
                .single();
    }

    private void startedAnHourAgo(JsonNode order) {
        jdbc.sql("update orders set payment_started_at = now() - interval '1 hour' where id = ?")
                .param(id(order))
                .update();
    }

    private static UUID id(JsonNode order) {
        return UUID.fromString(order.get("id").asText());
    }
}
