package com.ticking.shared;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.ticking.ApiTest;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

class BodyLimitTests extends ApiTest {

    private static String body(int size) {
        return "{\"email\":\"" + "a".repeat(size) + "\"}";
    }

    @Test
    void aJsonBodyAboveTheLimitIsRefusedWith413() throws Exception {
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(body(70 * 1024)))
                .andExpect(status().isPayloadTooLarge())
                .andExpect(jsonPath("$.status").value(413));
    }

    @Test
    void aBodyWithinTheLimitStillReachesTheEndpoint() throws Exception {
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(body(100)))
                .andExpect(status().is4xxClientError())
                .andExpect(result -> {
                    if (result.getResponse().getStatus() == 413) {
                        throw new AssertionError("A small body was refused");
                    }
                });
    }

    @Test
    void aVenueLayoutMayBeLargerThanOtherBodiesButNotWithoutLimit() throws Exception {
        UUID venue = UUID.randomUUID();
        // 100 KB, the largest layout the endpoint accepts: it is not cut off by the general limit.
        mockMvc.perform(put("/api/admin/venues/{id}", venue)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(100 * 1024)))
                .andExpect(result -> {
                    if (result.getResponse().getStatus() == 413) {
                        throw new AssertionError("A venue layout of 100 KB was refused");
                    }
                });
        mockMvc.perform(put("/api/admin/venues/{id}", venue)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(300 * 1024)))
                .andExpect(status().isPayloadTooLarge());
    }
}
