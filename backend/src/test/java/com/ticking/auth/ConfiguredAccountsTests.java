package com.ticking.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.ticking.ApiTest;
import com.ticking.auth.domain.Role;
import com.ticking.auth.domain.User;
import java.util.EnumSet;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.test.context.TestPropertySource;

@TestPropertySource(properties = {
    "ticking.auth.accounts.admin.email=Boss@Example.com",
    "ticking.auth.accounts.admin.password=configured-password",
    "ticking.auth.accounts.staff.email=door@example.com",
    "ticking.auth.accounts.staff.password=configured-password"
})
class ConfiguredAccountsTests extends ApiTest {

    @Autowired
    @Qualifier("configuredAccounts")
    private ApplicationRunner accounts;

    @Autowired
    private ApplicationArguments arguments;

    @Test
    void createsTheConfiguredAdministrator() throws Exception {
        accounts.run(arguments);

        assertThat(users.findByEmail("boss@example.com"))
                .get()
                .extracting(User::getRoles)
                .isEqualTo(EnumSet.of(Role.CUSTOMER, Role.ADMIN));
        signInWith("configured-password", 200);
    }

    @Test
    void createsEachConfiguredRoleAndSkipsTheRest() throws Exception {
        long before = users.count();

        accounts.run(arguments);

        assertThat(users.findByEmail("door@example.com").orElseThrow().getRoles())
                .containsExactlyInAnyOrder(Role.CUSTOMER, Role.STAFF);
        // Running again creates nothing, and no producer was configured.
        assertThat(users.count()).isEqualTo(before);
    }

    @Test
    void takesBackAnAccountThatAlreadyUsedTheEmail() throws Exception {
        users.findByEmail("boss@example.com").ifPresent(users::delete);
        users.saveAndFlush(User.withPassword(
                "boss@example.com", "Someone else", "not-a-matching-hash", EnumSet.of(Role.CUSTOMER)));

        accounts.run(arguments);

        assertThat(users.findByEmail("boss@example.com").orElseThrow().getRoles()).contains(Role.ADMIN);
        signInWith("configured-password", 200);
    }

    private void signInWith(String password, int expected) throws Exception {
        mockMvc.perform(json(post("/api/auth/login"), Map.of("email", "boss@example.com", "password", password)))
                .andExpect(status().is(expected));
    }
}
