package com.ticking.reservations.domain;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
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

    public List<ClaimedSeat> numberedSeats() {
        return seats.stream().filter(seat -> !seat.standing()).toList();
    }

    /** The standing places of the hold, counted by zone. */
    public List<StandingPlaces> standingPlaces() {
        Map<String, StandingPlaces> byZone = new LinkedHashMap<>();
        seats.stream()
                .filter(ClaimedSeat::standing)
                .forEach(seat -> byZone.merge(
                        seat.zoneId(),
                        new StandingPlaces(seat.zoneId(), seat.sectorName(), 1, seat.price()),
                        (first, next) -> new StandingPlaces(
                                first.zoneId(), first.name(), first.quantity() + 1, first.price())));
        return List.copyOf(byZone.values());
    }

    /** {@code price} is the final price of one place, in cents. */
    public record StandingPlaces(String zoneId, String name, int quantity, long price) {}
}
