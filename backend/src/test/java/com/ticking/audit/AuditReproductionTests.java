package com.ticking.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.ticking.PurchaseFlowTest;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Disabled;
import org.junit.jupiter.api.Test;

/**
 * Reproductions of the audit findings that were confirmed by running code. Each test states the
 * behavior the system SHOULD have, so it fails today; the fix PR removes the {@code @Disabled}.
 */
class AuditReproductionTests extends PurchaseFlowTest {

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
