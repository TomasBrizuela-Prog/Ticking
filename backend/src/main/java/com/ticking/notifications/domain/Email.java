package com.ticking.notifications.domain;

import java.time.Instant;
import java.util.UUID;

/**
 * An e-mail about an order or about an account. Order e-mails have no account id; account ones
 * have nothing else. The total is in cents. The last two are only of a reschedule.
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
        UUID accountId,
        Instant previousStartsAt,
        Instant refundUntil) {

    public enum Kind {
        TICKETS,
        REFUND,
        LATE_REFUND,
        CANCELLATION,
        RESCHEDULE,
        TRANSFER_SENT,
        TRANSFER_RECEIVED,
        TRANSFER_INVITE,
        HOLDER_CANCEL,
        HOLDER_RESCHEDULE,
        VERIFY_EMAIL,
        RESET_PASSWORD,
        SELLER_BROKEN
    }

    static Email aboutAccount(Kind kind, UUID accountId, String recipient) {
        return new Email(UUID.randomUUID(), kind, null, recipient, null, null, null, 0, accountId, null, null);
    }

    static Email aboutOrder(
            Kind kind, UUID orderId, String recipient, String eventName, String venueLabel, Instant startsAt, long total) {
        return new Email(
                UUID.randomUUID(), kind, orderId, recipient, eventName, venueLabel, startsAt, total, null, null, null);
    }

    Email rescheduled(Instant previous, Instant until) {
        return new Email(
                id, kind, orderId, recipient, eventName, venueLabel, startsAt, total, accountId, previous, until);
    }

    public boolean isAboutAccount() {
        return accountId != null;
    }
}
