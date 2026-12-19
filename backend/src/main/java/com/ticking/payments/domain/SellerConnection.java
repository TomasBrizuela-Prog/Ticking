package com.ticking.payments.domain;

import java.time.Instant;
import java.util.UUID;

/** The Mercado Pago account of an organization. Both tokens are encrypted. */
public record SellerConnection(
        UUID organizationId,
        String mpUserId,
        String encryptedAccessToken,
        String encryptedRefreshToken,
        String publicKey,
        Status status,
        Instant expiresAt,
        UUID connectedBy,
        Instant connectedAt) {

    public enum Status {
        CONNECTED,
        BROKEN
    }
}
