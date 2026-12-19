package com.ticking.orders.api;

import java.time.Instant;
import java.util.UUID;

/**
 * What happens to an order. Published inside the transaction that does it, so listeners that
 * write to the database succeed or fail together with it.
 */
public final class OrderEvents {

    private OrderEvents() {}

    /** The order as a buyer needs to read it. The total is in cents. */
    public record Receipt(
            UUID orderId, String buyerEmail, String eventName, String venueLabel, Instant startsAt, long total) {}

    public record Paid(Receipt receipt) {}

    public record Refunded(Receipt receipt) {}

    /** The payment was approved after the seats were gone, and the money went back. */
    public record LateRefunded(Receipt receipt) {}

    /** The performance was cancelled: the money is going back. */
    public record Cancelled(Receipt receipt) {}

    /** The receipt has the new date; a refund can be asked for until {@code refundUntil}. */
    public record Rescheduled(Receipt receipt, Instant previousStartsAt, Instant refundUntil) {}

    public record ResendRequested(Receipt receipt, String requestKey) {}
}
