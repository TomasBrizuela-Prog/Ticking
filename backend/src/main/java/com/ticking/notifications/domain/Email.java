package com.ticking.notifications.domain;

import java.time.Instant;
import java.util.UUID;

/** An e-mail about an order. The total is in cents. */
public record Email(
        UUID id,
        Kind kind,
        UUID orderId,
        String recipient,
        String eventName,
        String venueLabel,
        Instant startsAt,
        long total) {

    public enum Kind {
        TICKETS,
        REFUND,
        LATE_REFUND
    }
}
