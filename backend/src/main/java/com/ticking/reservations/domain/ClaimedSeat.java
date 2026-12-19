package com.ticking.reservations.domain;

/**
 * One place inside a hold. Row and number are null for standing places, whose seat id only tells
 * them apart and never leaves the backend.
 */
public record ClaimedSeat(
        String seatId,
        String sectorId,
        String zoneId,
        String sectorName,
        String row,
        Integer number,
        String gate,
        long price) {

    public boolean standing() {
        return row == null;
    }
}
