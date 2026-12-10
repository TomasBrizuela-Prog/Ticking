package com.ticking.orders.api;

import java.time.Instant;
import java.util.UUID;

/**
 * What happens to orders, published inside the transaction that does it, so a listener that
 * writes to the database does it all or nothing with the order.
 */
public final class OrderEvents {

    private OrderEvents() {}

    /** The amount is in cents. */
    public record Receipt(
            UUID orderId, String buyerEmail, String eventName, String venueLabel, Instant startsAt, long total) {}

    public record Paid(Receipt receipt) {}

    public record Refunded(Receipt receipt) {}

    /** Someone asked to send the tickets again. The key tells two requests apart. */
    public record ResendRequested(Receipt receipt, String requestKey) {}
}
