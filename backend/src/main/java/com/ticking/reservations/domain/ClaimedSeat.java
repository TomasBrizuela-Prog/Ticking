package com.ticking.reservations.domain;

/** A seat inside a hold. Row and number are null for standing places. */
public record ClaimedSeat(
        String seatId, String sectorId, String sectorName, String row, Integer number, String gate, long price) {}
