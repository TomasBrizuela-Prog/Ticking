package com.ticking.venues.api;

import com.fasterxml.jackson.databind.JsonNode;
import com.ticking.venues.domain.SeatMapGenerator;
import com.ticking.venues.domain.Venue;
import com.ticking.venues.domain.VenueStore;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** What other modules may ask about venues. */
@Component
@RequiredArgsConstructor
public class VenueDirectory {

    private final VenueStore venues;

    public Optional<VenueInfo> find(String id) {
        return venues.find(id).map(VenueDirectory::describe);
    }

    public Optional<SeatMap> seatMap(String id) {
        return venues.find(id).map(venue -> SeatMapGenerator.generate(venue.id(), venue.spec()));
    }

    static VenueInfo describe(Venue venue) {
        List<Zone> zones = new ArrayList<>();
        for (JsonNode zone : venue.spec().path("zones")) {
            zones.add(new Zone(zone.path("id").asText(), zone.path("name").asText()));
        }
        return new VenueInfo(
                venue.id(), venue.name(), venue.city(), venue.spec().path("generator").asText(), zones);
    }

    public record VenueInfo(String id, String name, String city, String kind, List<Zone> zones) {}

    public record Zone(String id, String name) {}
}
