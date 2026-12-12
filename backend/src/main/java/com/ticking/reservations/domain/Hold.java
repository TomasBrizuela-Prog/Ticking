package com.ticking.reservations.domain;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record Hold(
        UUID id,
        UUID userId,
        UUID eventId,
        UUID performanceId,
        String idempotencyKey,
        Status status,
        Instant expiresAt,
        boolean inPayment,
        List<ClaimedSeat> seats) {

    public enum Status {
        ACTIVE,
        RELEASED,
        SOLD
    }

    public boolean isActiveAt(Instant moment) {
        return status == Status.ACTIVE && expiresAt.isAfter(moment);
    }

    public long total() {
        return seats.stream().mapToLong(ClaimedSeat::price).sum();
    }
}
