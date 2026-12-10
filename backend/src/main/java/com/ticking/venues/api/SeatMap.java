package com.ticking.venues.api;

import java.util.List;

/** Every place a venue can sell: numbered seats and standing areas. */
public record SeatMap(List<Seat> seats, List<StandingArea> standingAreas) {

    public record Seat(
            String id, String sectorId, String sectorName, String zoneId, String gate, String row, int number) {}

    /** Sold by capacity: its places are numbered only to tell them apart. */
    public record StandingArea(String sectorId, String name, String zoneId, String gate, int capacity) {

        public String placeId(String venueId, int place) {
            return venueId + ":" + sectorId + ":standing:" + place;
        }
    }
}
