package com.ticking.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.ticking.ApiTest;
import com.ticking.auth.domain.Role;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;

class RolePermissionTests extends ApiTest {

    private static final List<String> CUSTOMER =
            List.of("event:read", "order:create", "ticket:read:own", "account:manage:own");

    private static final List<String> PRODUCER = List.of(
            "event:create",
            "event:update:own",
            "performance:manage:own",
            "price:manage:own",
            "report:read:own",
            "order:read:own",
            "order:resend:own",
            "venue:read",
            "payment:connect:own");

    private static final List<String> ADMIN_ONLY =
            List.of("venue:manage", "user:manage", "role:assign", "order:refund", "report:read:all", "queue:manage",
                    "home:curate", "audit:read");

    private static List<String> expected(Role role) {
        List<String> permissions = new ArrayList<>(CUSTOMER);
        switch (role) {
            case CUSTOMER -> {}
            case STAFF -> permissions.add("ticket:validate");
            case PRODUCER -> permissions.addAll(PRODUCER);
            case ADMIN -> {
                permissions.add("ticket:validate");
                permissions.addAll(PRODUCER);
                permissions.addAll(ADMIN_ONLY);
            }
        }
        return permissions;
    }

    @ParameterizedTest
    @EnumSource(Role.class)
    void meReportsExactlyThePermissionsOfTheRole(Role role) throws Exception {
        var session = signIn(createUser(role));

        String body = mockMvc.perform(authorized(get("/api/me"), session))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        List<String> permissions = new ArrayList<>();
        objectMapper.readTree(body).get("permissions").forEach(node -> permissions.add(node.asText()));
        assertThat(permissions).containsExactlyInAnyOrderElementsOf(expected(role));
    }

    @ParameterizedTest(name = "{0} on {1} -> {2}")
    @CsvSource({
        "CUSTOMER, /api/me,              200",
        "CUSTOMER, /api/admin/users,     403",
        "CUSTOMER, /api/producer/events, 403",
        "CUSTOMER, /api/staff/events,    403",
        "STAFF,    /api/staff/events,    200",
        "STAFF,    /api/producer/events, 403",
        "STAFF,    /api/admin/users,     403",
        "PRODUCER, /api/producer/events, 200",
        "PRODUCER, /api/staff/events,    403",
        "PRODUCER, /api/admin/users,     403",
        "ADMIN,    /api/admin/users,     200",
        "ADMIN,    /api/producer/events, 200",
        "ADMIN,    /api/staff/events,    200",
    })
    void endpointsAreAllowedOrDeniedByRole(Role role, String path, int expectedStatus) throws Exception {
        var session = signIn(createUser(role));

        mockMvc.perform(authorized(get(path), session)).andExpect(status().is(expectedStatus));
    }
}
