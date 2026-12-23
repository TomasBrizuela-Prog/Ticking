package com.ticking.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.ticking.PurchaseFlowTest;
import com.ticking.payments.api.PaymentGateway;
import com.ticking.payments.api.PaymentGateway.Status;
import com.ticking.payments.api.PaymentUpdates;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Disabled;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Reproductions of the audit findings that were confirmed by running code. Each test states the
 * behavior the system SHOULD have, so it fails today; the fix PR removes the {@code @Disabled}.
 */
class AuditReproductionTests extends PurchaseFlowTest {

    @Autowired
    private PaymentUpdates updates;

    @Test
    @Disabled("AUD-005")
    void aSecondApprovedPaymentForAPaidOrderIsRefundedInsteadOfIgnored() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        JsonNode paid = pay(buyer, order);
        assertThat(paid.get("status").asText()).isEqualTo("paid");
        UUID orderId = UUID.fromString(order.get("id").asText());

        // The provider reports a second, different approved payment of the same amount.
        updates.apply(new PaymentGateway.Payment(
                "duplicate-" + orderId, orderId, Status.APPROVED, null, order.get("total").asLong(), null));

        // The buyer was charged twice: the duplicate must be queued for a refund.
        int refunds = jdbc.sql("select count(*) from refund_tasks where order_id = ?")
                .param(orderId)
                .query(Integer.class)
                .single();
        assertThat(refunds).isEqualTo(1);
    }

    @Test
    @Disabled("AUD-006")
    void twoParallelRefreshesWithTheSameCookieDoNotEndTheSession() throws Exception {
        Session first = signIn(createUser());
        CountDownLatch go = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        List<Future<Integer>> calls = new ArrayList<>();
        for (int i = 0; i < 2; i++) {
            Callable<Integer> call = () -> {
                go.await();
                return mockMvc.perform(post("/api/auth/refresh").cookie(first.refreshCookie()))
                        .andReturn()
                        .getResponse()
                        .getStatus();
            };
            calls.add(pool.submit(call));
        }
        go.countDown();
        List<Integer> statuses = new ArrayList<>();
        for (Future<Integer> call : calls) {
            statuses.add(call.get());
        }
        pool.shutdown();

        // Two tabs refreshing at once is normal use: neither should be logged out.
        assertThat(statuses).containsOnly(200);
        mockMvc.perform(post("/api/auth/refresh").cookie(first.refreshCookie()))
                .andExpect(status().isOk());
    }

    private JsonNode pay(Session buyer, JsonNode order) throws Exception {
        return pay(buyer, order, false);
    }
}
