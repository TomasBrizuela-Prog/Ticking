package com.ticking.orders.domain;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * One attempt to buy what a hold has. {@code expiresAt} is when the hold ran out before paying;
 * the payment fields are null until the buyer pays.
 */
public record Order(
        UUID id,
        UUID userId,
        UUID eventId,
        UUID performanceId,
        UUID holdId,
        Status status,
        long total,
        long serviceFee,
        String buyerEmail,
        String eventName,
        String venueLabel,
        Instant startsAt,
        Instant expiresAt,
        List<Line> lines,
        Payment payment,
        UUID organizationId,
        Instant refundUntil) {

    public enum Status {
        PENDING,
        /** The provider has not decided yet; the seats are kept meanwhile. */
        PAYMENT_PENDING,
        PAID,
        REJECTED,
        /** Money was taken that has to go back. */
        REFUND_PENDING,
        REFUNDED
    }

    public enum RefundReason {
        ADMIN,
        /** Approved after the seats were gone. */
        LATE,
        /** The performance was cancelled. */
        CANCELLED,
        /** The buyer did not want the new date. */
        RESCHEDULE
    }

    /** {@code awaitingSince} is set once the provider answered that the payment is in process. */
    public record Payment(
            String provider,
            String id,
            String detail,
            Instant startedAt,
            Instant awaitingSince,
            RefundReason refundReason) {

        static final Payment NONE = new Payment(null, null, null, null, null, null);
    }

    /** One place of the order. Row and number are null for standing places. */
    public record Line(String seatId, String sectorName, String row, Integer number, String gate, long price) {

        public boolean standing() {
            return row == null;
        }
    }

    /** {@code price} is the final price of one place, in cents. */
    public record StandingPlaces(String name, int quantity, long price) {}

    public List<Line> numberedLines() {
        return lines.stream().filter(line -> !line.standing()).toList();
    }

    public List<StandingPlaces> standingPlaces() {
        return count(lines);
    }

    static List<StandingPlaces> count(List<Line> lines) {
        Map<String, StandingPlaces> byName = new LinkedHashMap<>();
        lines.stream()
                .filter(Line::standing)
                .forEach(line -> byName.merge(
                        line.sectorName() + ":" + line.price(),
                        new StandingPlaces(line.sectorName(), 1, line.price()),
                        (first, next) -> new StandingPlaces(
                                first.name(), first.quantity() + 1, first.price())));
        return List.copyOf(byName.values());
    }

    public boolean isAwaitingPayment() {
        return status == Status.PENDING || status == Status.PAYMENT_PENDING;
    }
}
