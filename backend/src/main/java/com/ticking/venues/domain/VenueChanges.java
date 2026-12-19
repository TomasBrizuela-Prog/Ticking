package com.ticking.venues.domain;

import com.fasterxml.jackson.databind.JsonNode;
import com.ticking.shared.api.ApiException;
import com.ticking.venues.api.SeatMap;
import com.ticking.venues.api.VenueUsage;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/** A venue with sales may grow, but every place somebody has must stay where it was. */
@Component
@RequiredArgsConstructor
public class VenueChanges {

    private final List<VenueUsage> usage;

    public void requireKeepsTaken(String venueId, JsonNode newSpec) {
        Map<String, String> taken = new HashMap<>();
        usage.forEach(source -> taken.putAll(source.takenPlaces(venueId)));
        if (taken.isEmpty()) {
            return;
        }
        SeatMap next = SeatMapGenerator.generate(venueId, newSpec);
        Map<String, String> places = new HashMap<>();
        next.seats().forEach(seat -> places.put(seat.id(), seat.zoneId()));
        next.standingAreas().forEach(area -> {
            for (int place = 1; place <= area.capacity(); place++) {
                places.put(area.placeId(venueId, place), area.zoneId());
            }
        });
        boolean removed = taken.entrySet().stream()
                .anyMatch(entry -> !places.containsKey(entry.getKey())
                        || (!"*".equals(entry.getValue()) && !places.get(entry.getKey()).equals(entry.getValue())));
        if (removed) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "Tickets were already sold for this venue: places can be added, but not removed or "
                            + "moved to another zone.");
        }
    }
}
