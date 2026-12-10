package com.ticking.ticketing.domain;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * The content of a ticket's QR: the ticket id signed with a server secret, so a code cannot be
 * made up. Format: {@code TKG1.<id>.<signature>}.
 */
@Component
public class TicketCodes {

    private static final String VERSION = "TKG1";
    private static final String ALGORITHM = "HmacSHA256";
    private static final Base64.Encoder ENCODER = Base64.getUrlEncoder().withoutPadding();

    private final SecretKeySpec key;

    public TicketCodes(@Value("${ticking.ticketing.signing-secret}") String secret) {
        if (secret.length() < 32) {
            throw new IllegalStateException("ticking.ticketing.signing-secret must have at least 32 characters");
        }
        this.key = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), ALGORITHM);
    }

    public String codeFor(UUID ticketId) {
        String payload = ENCODER.encodeToString(ByteBuffer.allocate(16)
                .putLong(ticketId.getMostSignificantBits())
                .putLong(ticketId.getLeastSignificantBits())
                .array());
        return VERSION + "." + payload + "." + sign(payload);
    }

    /** The ticket id of a code, or of an id typed by hand. Empty if the signature is wrong. */
    public Optional<UUID> read(String code) {
        String[] parts = code.strip().split("\\.");
        try {
            if (parts.length == 1) {
                return Optional.of(UUID.fromString(parts[0]));
            }
            if (parts.length != 3 || !VERSION.equals(parts[0]) || !matches(sign(parts[1]), parts[2])) {
                return Optional.empty();
            }
            ByteBuffer bytes = ByteBuffer.wrap(Base64.getUrlDecoder().decode(parts[1]));
            return Optional.of(new UUID(bytes.getLong(), bytes.getLong()));
        } catch (RuntimeException unreadable) {
            return Optional.empty();
        }
    }

    private static boolean matches(String expected, String given) {
        return MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.UTF_8), given.getBytes(StandardCharsets.UTF_8));
    }

    private String sign(String payload) {
        try {
            Mac mac = Mac.getInstance(ALGORITHM);
            mac.init(key);
            return ENCODER.encodeToString(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("Cannot sign tickets", exception);
        }
    }
}
