package com.ticking.orders.domain;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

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
        List<Line> lines) {

    public enum Status {
        PENDING,
        PAID,
        REJECTED,
        REFUNDED
    }

    /** One seat of the order. Row and number are null for standing places. */
    public record Line(String seatId, String sectorName, String row, Integer number, String gate, long price) {}
}
