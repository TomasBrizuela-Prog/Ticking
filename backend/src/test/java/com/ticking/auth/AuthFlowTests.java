package com.ticking.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.ticking.ApiTest;
import com.ticking.auth.domain.User;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;

class AuthFlowTests extends ApiTest {

    @Autowired
    private JdbcClient jdbc;

    private static Map<String, String> registration(String email) {
        return Map.of("email", email, "password", PASSWORD, "displayName", "New Person");
    }

    @Test
    void registrationCreatesACustomerAndSignsThemIn() throws Exception {
        String email = "New-" + UUID.randomUUID() + "@Example.com";

        var result = mockMvc.perform(json(post("/api/auth/register"), registration(email)))
                .andExpect(status().isCreated())
                .andExpect(cookie().httpOnly("ticking_refresh", true))
                .andExpect(cookie().path("ticking_refresh", "/api/auth"))
                .andReturn();

        mockMvc.perform(authorized(get("/api/me"), session(result)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(email.toLowerCase()))
                .andExpect(jsonPath("$.roles[0]").value("CUSTOMER"));
    }

    @Test
    void theSameEmailCannotRegisterTwice() throws Exception {
        String email = "twice-" + UUID.randomUUID() + "@example.com";
        mockMvc.perform(json(post("/api/auth/register"), registration(email)))
                .andExpect(status().isCreated());

        mockMvc.perform(json(post("/api/auth/register"), registration(email.toUpperCase())))
                .andExpect(status().isConflict())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
    }

    @Test
    void invalidFieldsAreReportedAsProblemDetails() throws Exception {
        mockMvc.perform(json(post("/api/auth/register"),
                        Map.of("email", "nope", "password", "short", "displayName", "")))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.errors.email").exists())
                .andExpect(jsonPath("$.errors.password").exists())
                .andExpect(jsonPath("$.errors.displayName").exists());
    }

    @Test
    void wrongPasswordAndUnknownEmailGetTheSameAnswer() throws Exception {
        User user = createUser();
        for (String email : new String[] {user.getEmail(), "nobody@example.com"}) {
            mockMvc.perform(json(post("/api/auth/login"), Map.of("email", email, "password", "wrong-password")))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.detail").value("The email or password is not correct."));
        }
    }

    @Test
    void protectedEndpointsRequireAValidToken() throws Exception {
        mockMvc.perform(get("/api/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
        mockMvc.perform(authorized(get("/api/me"), new Session("not-a-token", null)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void refreshRotatesTheToken() throws Exception {
        Session first = signIn(createUser());

        Session second = session(mockMvc.perform(post("/api/auth/refresh").cookie(first.refreshCookie()))
                .andExpect(status().isOk())
                .andReturn());

        assertThat(second.refreshCookie().getValue()).isNotEqualTo(first.refreshCookie().getValue());
        mockMvc.perform(authorized(get("/api/me"), second)).andExpect(status().isOk());
    }

    @Test
    void reusingARefreshTokenAfterTheGraceWindowRevokesTheWholeFamily() throws Exception {
        User user = createUser();
        Session first = signIn(user);
        Session second = session(mockMvc.perform(post("/api/auth/refresh").cookie(first.refreshCookie()))
                .andExpect(status().isOk())
                .andReturn());
        // The first token was used 11 seconds ago: too late to be another tab.
        jdbc.sql("update refresh_tokens set revoked_at = now() - interval '11 seconds' where user_id = ? and revoked_at is not null")
                .param(user.getId())
                .update();

        mockMvc.perform(post("/api/auth/refresh").cookie(first.refreshCookie()))
                .andExpect(status().isUnauthorized())
                .andExpect(cookie().maxAge("ticking_refresh", 0));

        mockMvc.perform(post("/api/auth/refresh").cookie(second.refreshCookie()))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void reusingARefreshTokenARightAwayGivesANewTokenOfTheSameSession() throws Exception {
        Session first = signIn(createUser());
        Session second = session(mockMvc.perform(post("/api/auth/refresh").cookie(first.refreshCookie()))
                .andExpect(status().isOk())
                .andReturn());

        Session other = session(mockMvc.perform(post("/api/auth/refresh").cookie(first.refreshCookie()))
                .andExpect(status().isOk())
                .andReturn());

        assertThat(other.refreshCookie().getValue())
                .isNotEqualTo(second.refreshCookie().getValue())
                .isNotEqualTo(first.refreshCookie().getValue());
        mockMvc.perform(authorized(get("/api/me"), other)).andExpect(status().isOk());
        mockMvc.perform(post("/api/auth/refresh").cookie(second.refreshCookie())).andExpect(status().isOk());
    }

    @Test
    void aTokenOfASessionSignedOutAMomentAgoIsNotGivenANewOne() throws Exception {
        Session first = signIn(createUser());
        Session second = session(mockMvc.perform(post("/api/auth/refresh").cookie(first.refreshCookie()))
                .andExpect(status().isOk())
                .andReturn());
        mockMvc.perform(post("/api/auth/logout").cookie(second.refreshCookie())).andExpect(status().isNoContent());

        mockMvc.perform(post("/api/auth/refresh").cookie(first.refreshCookie()))
                .andExpect(status().isUnauthorized());
    }

    @Test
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

        // Two tabs refreshing at once is normal use: neither is signed out.
        assertThat(statuses).containsOnly(200);
    }

    @Test
    void logoutEndsTheSessionAndCanBeRepeated() throws Exception {
        Session session = signIn(createUser());

        for (int attempt = 0; attempt < 2; attempt++) {
            mockMvc.perform(post("/api/auth/logout").cookie(session.refreshCookie()))
                    .andExpect(status().isNoContent())
                    .andExpect(cookie().maxAge("ticking_refresh", 0));
        }

        mockMvc.perform(post("/api/auth/refresh").cookie(session.refreshCookie()))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void refreshWithoutACookieIsRejected() throws Exception {
        mockMvc.perform(post("/api/auth/refresh")).andExpect(status().isUnauthorized());
    }

    @Test
    void googleSignInIsHiddenWhenItIsNotConfigured() throws Exception {
        mockMvc.perform(get("/api/auth/providers"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.google").value(false));
    }
}
