package com.ticking.auth;

import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.ticking.ApiTest;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

@TestPropertySource(properties = {
    "ticking.auth.google.client-id=test-client-id",
    "ticking.auth.google.client-secret=test-client-secret"
})
class GoogleSignInTests extends ApiTest {

    @Test
    void isOfferedWhenConfigured() throws Exception {
        mockMvc.perform(get("/api/auth/providers")).andExpect(jsonPath("$.google").value(true));
    }

    @Test
    void redirectsToGoogle() throws Exception {
        mockMvc.perform(get("/oauth2/authorization/google"))
                .andExpect(status().is3xxRedirection())
                .andExpect(header().string("Location", startsWith("https://accounts.google.com/")));
    }
}
