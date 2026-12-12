package com.ticking.ticketing.domain;

import java.time.Instant;
import java.util.UUID;

/** The right to one seat. Row and number are null for standing places. */
public record Ticket(
        UUID id,
        UUID orderId,
        UUID userId,
        UUID eventId,
        UUID performanceId,
        String seatId,
        String sectorName,
        String row,
        Integer number,
        String gate,
        long price,
        String buyerEmail,
        String eventName,
        String venueLabel,
        Instant startsAt,
        Instant usedAt,
        boolean voided) {}
