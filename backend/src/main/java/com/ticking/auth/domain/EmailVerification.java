package com.ticking.auth.domain;

import com.ticking.auth.api.AccountEvents;
import com.ticking.shared.api.ApiException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Proves that the owner of an account reads its e-mail. The link's token is signed, not stored:
 * it names the account and when it expires, and only works for the address it was sent to.
 */
@Service
public class EmailVerification {

    static final Duration LIFETIME = Duration.ofHours(24);

    private static final String ALGORITHM = "HmacSHA256";
    private static final Base64.Encoder ENCODER = Base64.getUrlEncoder().withoutPadding();

    private final UserRepository users;
    private final ApplicationEventPublisher events;
    /** Derived from the access token secret, so neither kind of token passes for the other. */
    private final SecretKey key;

    EmailVerification(UserRepository users, ApplicationEventPublisher events, SecretKey jwtKey) {
        this.users = users;
        this.events = events;
        this.key = new SecretKeySpec(sign(jwtKey, "email-verification"), ALGORITHM);
    }

    /** Sends a new link, at most once a minute. Does nothing for a verified account. */
    @Transactional
    public void send(UUID userId) {
        User user = users.findById(userId).orElseThrow();
        if (user.isEmailVerified()) {
            return;
        }
        if (users.claimVerificationEmail(userId) == 0) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "Wait a minute before asking again.");
        }
        events.publishEvent(new AccountEvents.VerificationRequested(userId, user.getEmail()));
    }

    @Transactional(readOnly = true)
    public Optional<String> newToken(UUID userId) {
        return users.findById(userId)
                .filter(user -> !user.isEmailVerified())
                .map(user -> token(user, Instant.now().plus(LIFETIME)));
    }

    /** Confirming again changes nothing. */
    @Transactional
    public void confirm(String token) {
        String[] parts = token.split("\\.", -1);
        if (parts.length != 3) {
            throw invalid();
        }
        User user = parse(parts);
        user.markEmailVerified();
    }

    @Transactional(readOnly = true)
    public boolean isVerified(UUID userId) {
        return users.findById(userId).map(User::isEmailVerified).orElse(false);
    }

    /** The account named by a token that is authentic and not expired. */
    private User parse(String[] parts) {
        try {
            UUID userId = UUID.fromString(parts[0]);
            Instant expiresAt = Instant.ofEpochSecond(Long.parseLong(parts[1]));
            User user = users.findById(userId).orElseThrow(EmailVerification::invalid);
            boolean authentic = MessageDigest.isEqual(
                    token(user, expiresAt).getBytes(StandardCharsets.UTF_8),
                    String.join(".", parts).getBytes(StandardCharsets.UTF_8));
            if (!authentic || !expiresAt.isAfter(Instant.now())) {
                throw invalid();
            }
            return user;
        } catch (IllegalArgumentException exception) {
            throw invalid();
        }
    }

    /** {@code userId.expiry.signature} */
    String token(User user, Instant expiresAt) {
        String payload = user.getId() + "." + expiresAt.getEpochSecond();
        return payload + "." + ENCODER.encodeToString(sign(key, payload + "." + user.getEmail()));
    }

    private static byte[] sign(SecretKey secret, String text) {
        try {
            Mac mac = Mac.getInstance(ALGORITHM);
            mac.init(secret);
            return mac.doFinal(text.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException(ALGORITHM + " is not available", exception);
        }
    }

    private static ApiException invalid() {
        return new ApiException(HttpStatus.BAD_REQUEST, "That link is not valid any more.");
    }
}
