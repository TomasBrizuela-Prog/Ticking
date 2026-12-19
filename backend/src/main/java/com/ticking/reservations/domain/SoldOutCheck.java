package com.ticking.reservations.domain;

import com.ticking.catalog.api.EventDirectory;
import com.ticking.queue.api.PerformanceStock;
import com.ticking.venues.api.SeatMap;
import com.ticking.venues.api.VenueDirectory;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Sold out means paid for: held places can still come back. The queue asks every second, so the
 * capacity of a venue, which takes generating its seats, is remembered for a minute.
 */
@Component
@RequiredArgsConstructor
class SoldOutCheck implements PerformanceStock {

    private static final Duration REMEMBERED = Duration.ofMinutes(1);

    private final HoldStore holds;
    private final EventDirectory events;
    private final VenueDirectory venues;
    private final Map<String, Capacity> capacities = new ConcurrentHashMap<>();

    @Override
    public boolean isSoldOut(UUID eventId, UUID performanceId) {
        return events.findOnSale(eventId)
                .map(event -> {
                    int capacity = capacityOf(event.venueId());
                    return capacity > 0 && holds.soldPlaces(performanceId) >= capacity;
                })
                .orElse(false);
    }

    private int capacityOf(String venueId) {
        Capacity known = capacities.get(venueId);
        if (known == null || known.until().isBefore(Instant.now())) {
            int places = venues.seatMap(venueId)
                    .map(map -> map.seats().size()
                            + map.standingAreas().stream().mapToInt(SeatMap.StandingArea::capacity).sum())
                    .orElse(0);
            known = new Capacity(places, Instant.now().plus(REMEMBERED));
            capacities.put(venueId, known);
        }
        return known.places();
    }

    private record Capacity(int places, Instant until) {}
}
