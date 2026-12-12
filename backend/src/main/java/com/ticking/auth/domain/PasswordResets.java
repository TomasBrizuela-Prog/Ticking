package com.ticking.auth.domain;

import com.ticking.auth.api.AccountEvents;
import com.ticking.shared.api.ApiException;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Choosing a new password through a link sent to the account's e-mail. */
@Service
public class PasswordResets {

    static final Duration LIFETIME = Duration.ofHours(1);

    private final UserRepository users;
    private final RefreshTokenRepository refreshTokens;
    private final PasswordEncoder passwordEncoder;
    private final ApplicationEventPublisher events;
    private final JdbcClient jdbc;
    private final SecureRandom random = new SecureRandom();

    PasswordResets(
            UserRepository users,
            RefreshTokenRepository refreshTokens,
            PasswordEncoder passwordEncoder,
            ApplicationEventPublisher events,
            JdbcClient jdbc) {
        this.users = users;
        this.refreshTokens = refreshTokens;
        this.passwordEncoder = passwordEncoder;
        this.events = events;
        this.jdbc = jdbc;
    }

    /**
     * Does the same from the outside whether or not there is an account: nothing tells which
     * e-mails are registered. At most one link a minute per account.
     */
    @Transactional
    public void request(String email) {
        users.findByEmail(User.normalizeEmail(email))
                .filter(user -> users.claimResetEmail(user.getId()) == 1)
                .ifPresent(user -> events.publishEvent(
                        new AccountEvents.PasswordResetRequested(user.getId(), user.getEmail())));
    }

    /** A new single-use token; only its hash is kept. */
    @Transactional
    public Optional<String> newToken(UUID userId) {
        if (!users.existsById(userId)) {
            return Optional.empty();
        }
        useAll(userId);
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        jdbc.sql("insert into password_reset_tokens (token_hash, user_id, expires_at) values (?, ?, ?)")
                .params(RefreshTokenService.hash(token), userId, Timestamp.from(Instant.now().plus(LIFETIME)))
                .update();
        return Optional.of(token);
    }

    /**
     * Changes the password and closes every session. Using the link also proves the address is
     * theirs.
     */
    @Transactional
    public void reset(String token, String newPassword) {
        // Marking it used in the same statement that reads it makes it work only once.
        UUID userId = jdbc.sql("""
                        update password_reset_tokens set used_at = now()
                        where token_hash = ? and used_at is null and expires_at > now()
                        returning user_id
                        """)
                .param(RefreshTokenService.hash(token))
                .query(UUID.class)
                .optional()
                .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "That link is not valid any more."));
        User user = users.findById(userId).orElseThrow();
        user.changePasswordHash(passwordEncoder.encode(newPassword));
        user.markEmailVerified();
        refreshTokens.revokeUser(userId, Instant.now());
    }

    private void useAll(UUID userId) {
        jdbc.sql("update password_reset_tokens set used_at = now() where user_id = ? and used_at is null")
                .param(userId)
                .update();
    }
}
