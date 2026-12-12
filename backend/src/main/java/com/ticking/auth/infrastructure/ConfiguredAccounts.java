package com.ticking.auth.infrastructure;

import com.ticking.auth.domain.RefreshTokenRepository;
import com.ticking.auth.domain.Role;
import com.ticking.auth.domain.User;
import com.ticking.auth.domain.UserRepository;
import java.time.Instant;
import java.util.EnumSet;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Makes sure the accounts described by the configuration exist. The configuration wins: an
 * account that already has one of those emails gets the configured password and role, and its
 * open sessions are closed if the password changed, so registering the address first gives
 * nobody access. Their addresses count as verified: whoever configures them vouches for them.
 */
@Component
@Order(ConfiguredAccounts.ORDER)
class ConfiguredAccounts implements ApplicationRunner {

    static final int ORDER = 1;

    private final UserRepository users;
    private final RefreshTokenRepository refreshTokens;
    private final PasswordEncoder passwordEncoder;
    private final Environment environment;

    ConfiguredAccounts(
            UserRepository users,
            RefreshTokenRepository refreshTokens,
            PasswordEncoder passwordEncoder,
            Environment environment) {
        this.users = users;
        this.refreshTokens = refreshTokens;
        this.passwordEncoder = passwordEncoder;
        this.environment = environment;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        ensure("admin", "Admin Ticking", Role.ADMIN);
        ensure("staff", "Staff Ticking", Role.STAFF);
        ensure("producer", "Producer Ticking", Role.PRODUCER);
    }

    private void ensure(String key, String displayName, Role role) {
        String email = property(key, "email");
        String password = property(key, "password");
        if (email.isBlank() && password.isBlank()) {
            return;
        }
        if (email.isBlank() || password.length() < 8 || password.length() > 72) {
            throw new IllegalStateException(
                    "The %s account needs both an email and a password of 8 to 72 characters.".formatted(key));
        }
        users.findByEmail(User.normalizeEmail(email))
                .ifPresentOrElse(
                        user -> restore(user, password, role),
                        () -> create(email, displayName, password, role));
    }

    private void create(String email, String displayName, String password, Role role) {
        User user = User.withPassword(
                email, displayName, passwordEncoder.encode(password), EnumSet.of(Role.CUSTOMER, role));
        user.markEmailVerified();
        users.saveAndFlush(user);
    }

    private void restore(User user, String password, Role role) {
        user.grant(role);
        user.markEmailVerified();
        String hash = user.getPasswordHash();
        if (hash == null || !passwordEncoder.matches(password, hash)) {
            user.changePasswordHash(passwordEncoder.encode(password));
            refreshTokens.revokeUser(user.getId(), Instant.now());
        }
    }

    private String property(String key, String name) {
        return environment.getProperty("ticking.auth.accounts.%s.%s".formatted(key, name), "");
    }
}
