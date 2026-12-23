package com.ticking.shared;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.ticking.ApiTest;
import com.ticking.auth.domain.User;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@TestPropertySource(
        properties = {
            "ticking.rate-limit.enabled=true",
            "ticking.rate-limit.rules.login.per-ip=5",
            "ticking.rate-limit.rules.login.per-account=3",
            "ticking.rate-limit.rules.login.window=1m",
            "ticking.rate-limit.rules.hold.per-ip=100",
            "ticking.rate-limit.rules.hold.per-account=2",
            "ticking.rate-limit.rules.hold.window=1m",
            "ticking.rate-limit.rules.availability.per-ip=3",
            "ticking.rate-limit.rules.availability.window=1m",
            "ticking.rate-limit.rules.inventory.per-ip=3",
            "ticking.rate-limit.rules.inventory.window=1m",
            "ticking.rate-limit.rules.order-check.per-ip=100",
            "ticking.rate-limit.rules.order-check.per-account=2",
            "ticking.rate-limit.rules.order-check.window=1m",
            "ticking.rate-limit.rules.order-resend.per-ip=100",
            "ticking.rate-limit.rules.order-resend.per-account=2",
            "ticking.rate-limit.rules.order-resend.window=1m",
            "ticking.rate-limit.rules.refund-request.per-ip=100",
            "ticking.rate-limit.rules.refund-request.per-account=2",
            "ticking.rate-limit.rules.refund-request.window=1m"
        })
class RateLimitTests extends ApiTest {

    @Test
    void oneAccountIsLimitedFromAnyAddress() throws Exception {
        User user = createUser();
        for (int attempt = 1; attempt <= 3; attempt++) {
            signInFrom("10.1.0." + attempt, user.getEmail()).andExpect(status().isUnauthorized());
        }

        ResultActions limited = signInFrom("10.1.0.9", user.getEmail().toUpperCase())
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("RATE_LIMITED"))
                .andExpect(jsonPath("$.status").value(429));
        // Three a minute: the next one is at most twenty seconds away.
        long retryAfter = Long.parseLong(limited.andReturn().getResponse().getHeader("Retry-After"));
        assertThat(retryAfter).isBetween(1L, 20L);
        // Other accounts are not affected.
        signInFrom("10.1.0.9", createUser().getEmail()).andExpect(status().isUnauthorized());
    }

    @Test
    void oneAddressIsLimitedAcrossAccounts() throws Exception {
        for (int attempt = 0; attempt < 5; attempt++) {
            signInFrom("10.2.0.1", UUID.randomUUID() + "@example.com").andExpect(status().isUnauthorized());
        }

        signInFrom("10.2.0.1", UUID.randomUUID() + "@example.com").andExpect(status().isTooManyRequests());
        signInFrom("10.2.0.2", UUID.randomUUID() + "@example.com").andExpect(status().isUnauthorized());
    }

    @Test
    void signedInEndpointsCountByAccount() throws Exception {
        Session first = signIn(createUser());
        Map<String, Object> hold = Map.of(
                "eventId", UUID.randomUUID(),
                "performanceId", UUID.randomUUID(),
                "seats", java.util.List.of("none"),
                "idempotencyKey", "key");
        for (int attempt = 0; attempt < 2; attempt++) {
            mockMvc.perform(authorized(json(post("/api/holds"), hold), first)).andExpect(status().isNotFound());
        }

        mockMvc.perform(authorized(json(post("/api/holds"), hold), first)).andExpect(status().isTooManyRequests());
        mockMvc.perform(authorized(json(post("/api/holds"), hold), signIn(createUser())))
                .andExpect(status().isNotFound());
    }

    @Test
    void thePublicAvailabilityRoutesAreLimitedByAddress() throws Exception {
        UUID event = UUID.randomUUID();
        for (String path : java.util.List.of("/api/events/{id}/availability", "/api/events/{id}/inventory")) {
            for (int call = 0; call < 3; call++) {
                mockMvc.perform(get(path, event).param("performanceId", UUID.randomUUID().toString())
                                .with(from("10.3." + path.length() + ".1")))
                        .andExpect(status().isNotFound());
            }
            mockMvc.perform(get(path, event).param("performanceId", UUID.randomUUID().toString())
                            .with(from("10.3." + path.length() + ".1")))
                    .andExpect(status().isTooManyRequests());
        }
    }

    @Test
    void checkingResendingAndRequestingARefundAreLimitedByAccount() throws Exception {
        Session buyer = signIn(createUser());
        UUID order = UUID.randomUUID();
        java.util.Map<String, MockHttpServletRequestBuilder> routes = java.util.Map.of(
                "check", post("/api/orders/{id}/verification", order),
                "resend", post("/api/orders/{id}/resend", order).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idempotencyKey\":\"k\"}"),
                "refund", post("/api/orders/{id}/refund-request", order));
        for (var route : routes.entrySet()) {
            for (int call = 0; call < 2; call++) {
                int answered = mockMvc.perform(authorized(route.getValue(), buyer)).andReturn().getResponse().getStatus();
                assertThat(answered).as(route.getKey()).isNotEqualTo(429);
            }
            mockMvc.perform(authorized(route.getValue(), buyer)).andExpect(status().isTooManyRequests());
        }
    }

    @Test
    void aForwardedForHeaderDoesNotGiveANewAddress() throws Exception {
        // Forwarded headers are not trusted by default: the limit counts the address of the connection.
        for (int attempt = 0; attempt < 5; attempt++) {
            mockMvc.perform(json(post("/api/auth/login"), Map.of("email", UUID.randomUUID() + "@example.com", "password", "x"))
                            .header("X-Forwarded-For", "203.0.113." + attempt)
                            .with(from("10.5.0.1")))
                    .andExpect(status().isUnauthorized());
        }
        mockMvc.perform(json(post("/api/auth/login"), Map.of("email", UUID.randomUUID() + "@example.com", "password", "x"))
                        .header("X-Forwarded-For", "203.0.113.99")
                        .with(from("10.5.0.1")))
                .andExpect(status().isTooManyRequests());
    }

    private static org.springframework.test.web.servlet.request.RequestPostProcessor from(String address) {
        return servlet -> {
            servlet.setRemoteAddr(address);
            return servlet;
        };
    }

    private ResultActions signInFrom(String address, String email) throws Exception {
        MockHttpServletRequestBuilder request =
                json(post("/api/auth/login"), Map.of("email", email, "password", "wrong-password"));
        return mockMvc.perform(request.with(servlet -> {
            servlet.setRemoteAddr(address);
            return servlet;
        }));
    }
}
