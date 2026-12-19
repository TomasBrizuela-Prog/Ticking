package com.ticking.queue.domain;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * The signed proof that a user was let in to buy one performance until a given time:
 * {@code user.performance.expiry.signature}.
 */
@Component
public class AdmissionTokens {

    private static final String ALGORITHM = "HmacSHA256";

    private final SecretKeySpec key;

    public AdmissionTokens(@Value("${ticking.queue.signing-secret}") String secret) {
        if (secret.length() < 32) {
            throw new IllegalStateException("ticking.queue.signing-secret needs at least 32 characters");
        }
        this.key = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), ALGORITHM);
    }

    public String issue(UUID userId, UUID performanceId, Instant expiresAt) {
        String payload = userId + "." + performanceId + "." + expiresAt.toEpochMilli();
        return payload + "." + sign(payload);
    }

    /** The expiry of a genuine token of that user and performance, expired or not. */
    public Optional<Instant> expiryOf(String token, UUID userId, UUID performanceId) {
        int dot = token.lastIndexOf('.');
        if (dot < 0) {
            return Optional.empty();
        }
        String payload = token.substring(0, dot);
        byte[] given = token.substring(dot + 1).getBytes(StandardCharsets.UTF_8);
        if (!MessageDigest.isEqual(sign(payload).getBytes(StandardCharsets.UTF_8), given)) {
            return Optional.empty();
        }
        String prefix = userId + "." + performanceId + ".";
        return payload.startsWith(prefix)
                ? Optional.of(Instant.ofEpochMilli(Long.parseLong(payload.substring(prefix.length()))))
                : Optional.empty();
    }

    private String sign(String payload) {
        try {
            Mac mac = Mac.getInstance(ALGORITHM);
            mac.init(key);
            // Separate from other uses of the same secret.
            mac.update("queue:".getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder()
                    .withoutPadding()
                    .encodeToString(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("Could not sign an admission", exception);
        }
    }
}
