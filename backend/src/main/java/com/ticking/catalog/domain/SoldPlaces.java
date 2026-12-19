package com.ticking.catalog.domain;

import com.ticking.catalog.api.PerformanceSales;
import com.ticking.venues.api.VenueUsage;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** What the upcoming performances in a venue already sold or held. */
@Component
@RequiredArgsConstructor
class SoldPlaces implements VenueUsage {

    private final EventRepository events;
    private final List<PerformanceSales> sales;

    @Override
    @Transactional(readOnly = true)
    public Map<String, String> takenPlaces(String venueId) {
        Map<String, String> places = new HashMap<>();
        Instant now = Instant.now();
        events.findByVenueId(venueId).stream()
                .flatMap(event -> event.getPerformances().stream())
                .filter(performance -> !performance.isCancelled() && performance.startsAt().isAfter(now))
                .forEach(performance -> sales.forEach(seats -> places.putAll(seats.takenPlaces(performance.id()))));
        return places;
    }
}
