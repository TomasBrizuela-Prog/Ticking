package com.ticking.payments;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.ticking.PurchaseFlowTest;
import com.ticking.auth.domain.Role;
import com.ticking.auth.domain.User;
import com.ticking.payments.api.PaymentGateway;
import com.ticking.payments.api.PaymentUnavailableException;
import com.ticking.payments.api.PaymentUpdates;
import com.ticking.payments.domain.MarketplaceOAuth;
import com.ticking.payments.domain.SecretCipher;
import com.ticking.payments.domain.SellerConnections;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;

/** Each producer connects their own account and is paid in it. */
@Import(MarketplaceTests.FakeMarketplace.class)
@TestPropertySource(properties = "ticking.payments.gateway=fake")
class MarketplaceTests extends PurchaseFlowTest {

    @TestConfiguration
    static class FakeMarketplace {
        @Bean
        FakeGateway fakeGateway() {
            return new FakeGateway();
        }

        @Bean
        FakeOAuth fakeOAuth() {
            return new FakeOAuth();
        }
    }

    static class FakeOAuth implements MarketplaceOAuth {

        volatile String state;
        volatile String challenge;
        volatile String verifier;
        volatile boolean rejectRefresh;
        volatile boolean unreachable;
        volatile int renewals;

        @Override
        public String authorizationUrl(String newState, String codeChallenge) {
            state = newState;
            challenge = codeChallenge;
            return "https://auth.example/authorize?state=" + newState;
        }

        @Override
        public Tokens exchange(String code, String codeVerifier) {
            verifier = codeVerifier;
            return tokens("first");
        }

        @Override
        public Tokens refresh(String refreshToken) {
            if (unreachable) {
                throw new PaymentUnavailableException("Unreachable.", null);
            }
            if (rejectRefresh) {
                throw new RejectedException("invalid_grant");
            }
            assertThat(refreshToken).startsWith("refresh-");
            return tokens("renewal-" + ++renewals);
        }

        private static Tokens tokens(String suffix) {
            return new Tokens("access-" + suffix, "refresh-" + suffix, "4242", "public-key", Duration.ofDays(180));
        }
    }

    @Autowired
    private FakeGateway gateway;

    @Autowired
    private FakeOAuth oauth;

    @Autowired
    private SellerConnections connections;

    @Autowired
    private SecretCipher cipher;

    @Autowired
    private PaymentUpdates updates;

    private UUID organization;
    private User producer;

    @BeforeEach
    void becomeAMarketplace() {
        gateway.reset();
        gateway.sellerAccounts = true;
        oauth.rejectRefresh = false;
        oauth.unreachable = false;
        organization = jdbc.sql("select organization_id from events where id = ?")
                .param(eventId)
                .query(UUID.class)
                .single();
        producer = createUser(Role.PRODUCER);
        organizations.addMember(organization, producer.getId());
    }

    @AfterEach
    void stopBeingOne() {
        gateway.reset();
    }

    @Test
    void connectingStoresTheTokensEncryptedAndNeverSendsThemOut() throws Exception {
        Session session = signIn(producer);
        assertThat(sellerStatus(session)).isEqualTo("not_connected");

        connect(session);

        JsonNode seller = sellers(session).get(0);
        assertThat(seller.get("status").asText()).isEqualTo("connected");
        assertThat(seller.get("mpUserId").asText()).isEqualTo("4242");
        assertThat(seller.toString()).doesNotContain("access-first", "refresh-first");
        assertThat(column("access_token")).doesNotContain("access-first");
        assertThat(column("refresh_token")).doesNotContain("refresh-first");
        assertThat(cipher.decrypt(column("access_token"), organization.toString())).isEqualTo("access-first");
        assertThat(oauth.challenge).isEqualTo(SecretCipher.challengeOf(oauth.verifier));
        assertThat(audits("SELLER_CONNECTED")).isEqualTo(1);
    }

    @Test
    void theStateWorksOnceAndOnlyForWhoStarted() throws Exception {
        Session session = signIn(producer);
        User colleague = createUser(Role.PRODUCER);
        organizations.addMember(organization, colleague.getId());
        authorize(session);
        String state = oauth.state;

        callback(session, "made-up." + state.split("\\.")[1], 400);
        callback(session, state + "x", 400);
        callback(signIn(colleague), state, 400);
        callback(session, state, 200);
        callback(session, state, 400);
    }

    @Test
    void anExpiredStateIsNotAccepted() throws Exception {
        Session session = signIn(producer);
        authorize(session);
        jdbc.sql("update seller_authorizations set expires_at = now() - interval '1 second'").update();

        callback(session, oauth.state, 400);
        assertThat(sellerStatus(session)).isEqualTo("not_connected");
    }

    @Test
    void onlyMembersConnectAnOrganization() throws Exception {
        User stranger = createUser(Role.PRODUCER);
        String path = "/api/producer/payments/sellers/{id}/authorization";

        mockMvc.perform(authorized(post(path, organization), signIn(stranger))).andExpect(status().isForbidden());
        mockMvc.perform(authorized(post(path, organization), signIn(admin))).andExpect(status().isForbidden());
        mockMvc.perform(authorized(post(path, organization), buyer())).andExpect(status().isForbidden());
    }

    @Test
    void anEventIsNotPublishedOrSoldWithoutAConnection() throws Exception {
        Session session = signIn(producer);
        UUID draft = UUID.randomUUID();

        save(session, draft, "published", 422);
        save(session, draft, "draft", 200);
        assertThat(tryToHold(buyer(), seat(1))).isEqualTo(409);

        connect(session);

        save(session, draft, "published", 200);
        assertThat(tryToHold(buyer(), seat(1))).isEqualTo(200);
    }

    @Test
    void thePaymentAndItsRefundUseTheSellersAccountWithTheServiceFee() throws Exception {
        connect(signIn(producer));
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        assertThat(order.get("paymentPublicKey").asText()).isEqualTo("public-key");

        JsonNode paid = pay(buyer, order, false);

        PaymentGateway.NewPayment sent = gateway.requests.getLast();
        assertThat(sent.sellerId()).isEqualTo(organization);
        assertThat(sent.amount()).isEqualTo(FINAL_PRICE);
        assertThat(sent.applicationFee()).isEqualTo(100_000);
        JsonNode row = read(authorized(get("/api/producer/orders"), signIn(producer))).get(0);
        assertThat(row.get("serviceFee").asLong()).isEqualTo(100_000);
        assertThat(row.get("paymentId").asText()).startsWith("fake-");
        JsonNode report = read(authorized(get("/api/producer/sales"), signIn(producer)))
                .get("performances")
                .get(0);
        assertThat(report.get("revenue").asLong()).isEqualTo(FINAL_PRICE);
        assertThat(report.get("fee").asLong()).isEqualTo(100_000);
        assertThat(report.get("net").asLong()).isEqualTo(1_000_000);

        refund(signIn(admin), paid, 200);

        assertThat(gateway.refundSellers).endsWith(organization);
        // A full refund gives the fee back too: nothing of that sale is left in the report.
        JsonNode after = read(authorized(get("/api/producer/sales"), signIn(producer)))
                .get("performances")
                .get(0);
        assertThat(after.get("fee").asLong()).isZero();
        assertThat(after.get("net").asLong()).isZero();
    }

    @Test
    void aLostAnswerIsFoundInTheSellersAccount() throws Exception {
        connect(signIn(producer));
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        gateway.loseAnswer = true;
        assertThat(pay(buyer, order, false).get("status").asText()).isEqualTo("payment_pending");

        JsonNode verified = read(authorized(post("/api/orders/{id}/verification", id(order)), buyer));
        assertThat(verified.get("status").asText()).isEqualTo("payment_pending");
        reconciliation.reconcile();

        assertThat(read(authorized(get("/api/orders/{id}", id(order)), buyer)).get("status").asText())
                .isEqualTo("paid");
    }

    @Autowired
    private com.ticking.orders.domain.PaymentReconciliation reconciliation;

    @Autowired
    private com.ticking.orders.domain.RefundQueue refundQueue;

    @Test
    void massRefundsResumeWhereTheyStoppedAndNeverRefundTwice() throws Exception {
        connect(signIn(producer));
        Session buyer = buyer();
        JsonNode first = pay(buyer, order(buyer, hold(buyer, seat(1))), false);
        Session other = buyer();
        pay(other, order(other, hold(other, seat(2))), false);
        gateway.refundsFail = true;

        mockMvc.perform(authorized(json(post("/api/producer/events/{id}/cancellation", eventId), Map.of()), signIn(producer)))
                .andExpect(status().isNoContent());
        refundQueue.run();

        assertThat(read(authorized(get("/api/orders/{id}", id(first)), buyer)).get("status").asText())
                .isEqualTo("refund_pending");
        assertThat(gateway.refunded).isEmpty();

        gateway.refundsFail = false;
        refundQueue.run();
        reconciliation.reconcile();
        reconciliation.reconcile();

        assertThat(gateway.refunded).hasSize(2).doesNotHaveDuplicates();
        assertThat(gateway.refundSellers).containsOnly(organization);
        assertThat(read(authorized(get("/api/orders/{id}", id(first)), buyer)).get("status").asText())
                .isEqualTo("refunded");
    }

    @Test
    void aPaymentFromAnotherSellerNeverPaysAnOrder() throws Exception {
        connect(signIn(producer));
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));

        updates.apply(new PaymentGateway.Payment(
                "intruder", id(order), PaymentGateway.Status.APPROVED, null, FINAL_PRICE, UUID.randomUUID()));

        assertThat(read(authorized(get("/api/orders/{id}", id(order)), buyer)).get("status").asText())
                .isEqualTo("pending");
    }

    @Test
    void tokensAreRenewedBeforeTheyExpire() throws Exception {
        connect(signIn(producer));
        String before = column("access_token");

        connections.refreshExpiring();
        assertThat(column("access_token")).isEqualTo(before);

        expireIn("10 days");
        connections.refreshExpiring();

        assertThat(cipher.decrypt(column("access_token"), organization.toString())).startsWith("access-renewal");
        assertThat(cipher.decrypt(column("refresh_token"), organization.toString())).startsWith("refresh-renewal");
        assertThat(column("status")).isEqualTo("CONNECTED");
    }

    @Test
    void aRejectedRenewalBreaksTheConnectionAndWarnsTheProducer() throws Exception {
        connect(signIn(producer));
        expireIn("10 days");
        oauth.rejectRefresh = true;

        connections.refreshExpiring();

        assertThat(column("status")).isEqualTo("BROKEN");
        assertThat(jdbc.sql("select count(*) from email_outbox where kind = 'SELLER_BROKEN' and recipient = ?")
                        .param(producer.getEmail())
                        .query(Integer.class)
                        .single())
                .isEqualTo(1);
        assertThat(tryToHold(buyer(), seat(1))).isEqualTo(409);
        assertThat(audits("SELLER_BROKEN")).isEqualTo(1);
    }

    @Test
    void aProviderThatDoesNotAnswerBreaksItOnlyCloseToExpiry() throws Exception {
        connect(signIn(producer));
        oauth.unreachable = true;

        expireIn("10 days");
        connections.refreshExpiring();
        assertThat(column("status")).isEqualTo("CONNECTED");

        expireIn("1 day");
        connections.refreshExpiring();
        assertThat(column("status")).isEqualTo("BROKEN");
    }

    @Test
    void disconnectingIsRefusedWhileAPaymentIsInProcessAndAllowedOnceItIsSettled() throws Exception {
        Session session = signIn(producer);
        connect(session);
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        gateway.answer = PaymentGateway.Status.PENDING;
        pay(buyer, order, false);

        mockMvc.perform(authorized(delete("/api/producer/payments/sellers/{id}", organization), session))
                .andExpect(status().isConflict());
        assertThat(sellerStatus(session)).isEqualTo("connected");

        updates.apply(new PaymentGateway.Payment(
                gateway.of(id(order)), id(order), PaymentGateway.Status.APPROVED, null, FINAL_PRICE, organization));
        mockMvc.perform(authorized(delete("/api/producer/payments/sellers/{id}", organization), session))
                .andExpect(status().isNoContent());
    }

    @Test
    void disconnectingIsRefusedWhileARefundIsPending() throws Exception {
        Session session = signIn(producer);
        connect(session);
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        pay(buyer, order, false);
        gateway.refundsFail = true;
        refund(signIn(admin), order, 200);

        mockMvc.perform(authorized(delete("/api/producer/payments/sellers/{id}", organization), session))
                .andExpect(status().isConflict());

        gateway.refundsFail = false;
        reconciliation.reconcile();
        mockMvc.perform(authorized(delete("/api/producer/payments/sellers/{id}", organization), session))
                .andExpect(status().isNoContent());
    }

    @Test
    void disconnectingIsRefusedWhileAQueuedRefundIsNotDone() throws Exception {
        Session session = signIn(producer);
        connect(session);
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        pay(buyer, order, false);
        jdbc.sql("insert into refund_tasks (order_id, reason) values (?, 'CANCELLED')")
                .param(id(order))
                .update();

        mockMvc.perform(authorized(delete("/api/producer/payments/sellers/{id}", organization), session))
                .andExpect(status().isConflict());
    }

    @Test
    void aBrokenConnectionKeepsItsTokenForExistingOrdersButStopsNewSales() throws Exception {
        connect(signIn(producer));
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        JsonNode paid = pay(buyer, order, false);
        expireIn("10 days");
        oauth.rejectRefresh = true;
        connections.refreshExpiring();
        assertThat(column("status")).isEqualTo("BROKEN");

        assertThat(connections.accessToken(organization)).isPresent();
        assertThat(tryToHold(buyer(), seat(2))).isEqualTo(409);
        refund(signIn(admin), paid, 200);
        assertThat(gateway.refundSellers).endsWith(organization);
    }

    @Test
    void disconnectingDeletesTheTokens() throws Exception {
        Session session = signIn(producer);
        connect(session);

        mockMvc.perform(authorized(delete("/api/producer/payments/sellers/{id}", organization), session))
                .andExpect(status().isNoContent());

        assertThat(sellerStatus(session)).isEqualTo("not_connected");
        assertThat(audits("SELLER_DISCONNECTED")).isEqualTo(1);
    }

    private void connect(Session session) throws Exception {
        authorize(session);
        callback(session, oauth.state, 200);
    }

    private void authorize(Session session) throws Exception {
        read(authorized(post("/api/producer/payments/sellers/{id}/authorization", organization), session));
    }

    private void callback(Session session, String state, int expected) throws Exception {
        mockMvc.perform(authorized(
                        json(post("/api/producer/payments/callback"), Map.of("code", "the-code", "state", state)),
                        session))
                .andExpect(status().is(expected));
    }

    private JsonNode sellers(Session session) throws Exception {
        return read(authorized(get("/api/producer/payments/sellers"), session));
    }

    private String sellerStatus(Session session) throws Exception {
        return sellers(session).get(0).get("status").asText();
    }

    private void save(Session session, UUID id, String state, int expected) throws Exception {
        Map<String, Object> draft = Map.of(
                "organizationId", organization,
                "name", "New show",
                "category", "recitales",
                "description", "",
                "performances", List.of(Map.of("date", "2027-06-01", "time", "21:00")),
                "venueId", venueId,
                "prices", List.of(
                        Map.of("zoneId", "stand", "basePrice", 1_000_000),
                        Map.of("zoneId", "field", "basePrice", 1_000_000)),
                "status", state);
        mockMvc.perform(authorized(json(put("/api/producer/events/{id}", id), draft), session))
                .andExpect(status().is(expected));
    }

    private String column(String name) {
        return jdbc.sql("select " + name + " from seller_connections where organization_id = ?")
                .param(organization)
                .query(String.class)
                .single();
    }

    private void expireIn(String interval) {
        jdbc.sql("update seller_connections set expires_at = now() + cast(? as interval) where organization_id = ?")
                .params(interval, organization)
                .update();
    }

    private int audits(String action) {
        return jdbc.sql("select count(*) from audit_log where action = ? and subject_id = ?")
                .params(action, organization.toString())
                .query(Integer.class)
                .single();
    }

    private static UUID id(JsonNode order) {
        return UUID.fromString(order.get("id").asText());
    }
}
