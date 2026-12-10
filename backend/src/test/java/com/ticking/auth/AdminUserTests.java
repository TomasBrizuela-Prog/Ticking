package com.ticking.auth;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.ticking.ApiTest;
import com.ticking.auth.domain.Role;
import com.ticking.auth.domain.User;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class AdminUserTests extends ApiTest {

    @Test
    void searchesUsersByEmail() throws Exception {
        User target = createUser(Role.STAFF);
        Session admin = signIn(createUser(Role.ADMIN));

        mockMvc.perform(authorized(get("/api/admin/users").param("search", target.getEmail()), admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].email").value(target.getEmail()))
                .andExpect(jsonPath("$.items[0].passwordHash").doesNotExist());
    }

    @Test
    void assigningRolesChangesWhatTheUserCanDoAfterRefreshing() throws Exception {
        User target = createUser();
        Session targetSession = signIn(target);
        Session admin = signIn(createUser(Role.ADMIN));

        // Repeating the request leaves the same result.
        for (int attempt = 0; attempt < 2; attempt++) {
            mockMvc.perform(authorized(
                            json(patch("/api/admin/users/{id}", target.getId()),
                                    Map.of("roles", List.of("CUSTOMER", "PRODUCER"))),
                            admin))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.roles.length()").value(2));
        }

        Session refreshed = session(mockMvc.perform(
                        org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/auth/refresh")
                                .cookie(targetSession.refreshCookie()))
                .andReturn());
        mockMvc.perform(authorized(get("/api/producer/events"), refreshed)).andExpect(status().isOk());
    }

    @Test
    void onlyAdminsAssignRoles() throws Exception {
        User producer = createUser(Role.PRODUCER);

        mockMvc.perform(authorized(
                        json(patch("/api/admin/users/{id}", producer.getId()), Map.of("roles", List.of("ADMIN"))),
                        signIn(producer)))
                .andExpect(status().isForbidden());
    }

    @Test
    void anAdminCannotRemoveTheirOwnAdminRole() throws Exception {
        User admin = createUser(Role.ADMIN);

        mockMvc.perform(authorized(
                        json(patch("/api/admin/users/{id}", admin.getId()), Map.of("roles", List.of("CUSTOMER"))),
                        signIn(admin)))
                .andExpect(status().isConflict());
    }

    @Test
    void rejectsAnEmptyRoleListAndUnknownUsers() throws Exception {
        Session admin = signIn(createUser(Role.ADMIN));

        mockMvc.perform(authorized(
                        json(patch("/api/admin/users/{id}", UUID.randomUUID()), Map.of("roles", List.of())), admin))
                .andExpect(status().isBadRequest());
        mockMvc.perform(authorized(
                        json(patch("/api/admin/users/{id}", UUID.randomUUID()), Map.of("roles", List.of("CUSTOMER"))),
                        admin))
                .andExpect(status().isNotFound());
    }
}
