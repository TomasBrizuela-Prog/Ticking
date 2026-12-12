package com.ticking.notifications.domain;

import java.time.Instant;
import java.util.UUID;

/**
 * An e-mail about an order or about an account. Order e-mails have no account id; account ones
 * have nothing else. The total is in cents.
 */
public record Email(
        UUID id,
        Kind kind,
        UUID orderId,
        String recipient,
        String eventName,
        String venueLabel,
        Instant startsAt,
        long total,
        UUID accountId) {

    public enum Kind {
        TICKETS,
        REFUND,
        LATE_REFUND,
        VERIFY_EMAIL,
        RESET_PASSWORD
    }

    static Email aboutAccount(Kind kind, UUID accountId, String recipient) {
        return new Email(UUID.randomUUID(), kind, null, recipient, null, null, null, 0, accountId);
    }

    public boolean isAboutAccount() {
        return accountId != null;
    }
}
