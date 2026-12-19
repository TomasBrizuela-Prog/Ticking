package com.ticking.catalog.infrastructure;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ticking.catalog.domain.Event;
import com.ticking.catalog.domain.EventRepository;
import com.ticking.catalog.domain.EventStatus;
import com.ticking.catalog.domain.Performance;
import com.ticking.catalog.domain.ZonePrice;
import java.io.IOException;
import java.io.InputStream;
import java.time.Instant;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

/**
 * Sample published events for local development. Artists and teams are real, dates and prices
 * are made up. An event that someone already edited is left alone, except for the prices of
 * zones that its venue no longer has.
 */
@Component
@Profile("local")
@RequiredArgsConstructor
class LocalCatalogSeeder implements ApplicationRunner {

    private final EventRepository events;
    private final ObjectMapper objectMapper;

    @Override
    public void run(ApplicationArguments args) throws IOException {
        try (InputStream file = new ClassPathResource("seed/events.json").getInputStream()) {
            for (JsonNode entry : objectMapper.readTree(file)) {
                UUID id = UUID.fromString(entry.path("id").asText());
                Event existing = events.findById(id).orElse(null);
                // A draft without a venue is the placeholder earlier versions seeded.
                if (existing == null || existing.getVenueId() == null) {
                    events.save(toEvent(id, entry));
                } else {
                    boolean changed = false;
                    if (stillAsSeededBefore(existing, entry)) {
                        existing.schedule(performancesOf(entry));
                        changed = true;
                    }
                    if (pricedForAnOlderVenue(existing, entry)) {
                        existing.price(pricesOf(entry));
                        changed = true;
                    }
                    if (lacksDetails(existing) && entry.has("address")) {
                        inform(existing, entry);
                        changed = true;
                    }
                    if (changed) {
                        events.save(existing);
                    }
                }
            }
        }
    }

    /** Earlier versions seeded one performance: those events gain the later ones. */
    private static boolean stillAsSeededBefore(Event event, JsonNode entry) {
        Instant first = Instant.parse(entry.path("startsAt").asText());
        return entry.has("laterPerformances")
                && event.sortedPerformances().stream().map(Performance::startsAt).toList().equals(List.of(first));
    }

    /** A sample venue got a new model whose zones are not the ones the event was priced for. */
    private static boolean pricedForAnOlderVenue(Event event, JsonNode entry) {
        Set<String> zones = pricesOf(entry).stream().map(ZonePrice::zoneId).collect(Collectors.toSet());
        return entry.path("venueId").asText().equals(event.getVenueId())
                && event.getPrices().stream().anyMatch(price -> !zones.contains(price.zoneId()));
    }

    private static boolean lacksDetails(Event event) {
        return event.getDoorsOpen() == null && event.getAddress() == null && event.getMinimumAge() == null;
    }

    private static void inform(Event event, JsonNode entry) {
        event.inform(
                entry.hasNonNull("doorsOpen") ? LocalTime.parse(entry.path("doorsOpen").asText()) : null,
                entry.path("address").asText(null),
                entry.hasNonNull("minimumAge") ? entry.path("minimumAge").asInt() : null);
    }

    private static List<ZonePrice> pricesOf(JsonNode entry) {
        List<ZonePrice> prices = new ArrayList<>();
        entry.path("prices").forEach(price -> prices.add(new ZonePrice(
                price.path("zoneId").asText(),
                price.path("zoneName").asText(),
                price.path("basePrice").asLong())));
        return prices;
    }

    private static List<Instant> performancesOf(JsonNode entry) {
        List<Instant> times = new ArrayList<>(List.of(Instant.parse(entry.path("startsAt").asText())));
        entry.path("laterPerformances").forEach(time -> times.add(Instant.parse(time.asText())));
        return times;
    }

    private static Event toEvent(UUID id, JsonNode entry) {
        Instant startsAt = Instant.parse(entry.path("startsAt").asText());
        Event event = new Event(
                id,
                UUID.fromString(entry.path("organizationId").asText()),
                entry.path("name").asText(),
                entry.path("venueName").asText(),
                startsAt);
        event.describe(
                entry.path("name").asText(),
                entry.path("category").asText(),
                entry.path("description").asText(),
                null);
        event.placeAt(
                entry.path("venueId").asText(),
                entry.path("venueName").asText(),
                entry.path("city").asText());
        event.price(pricesOf(entry));
        event.schedule(performancesOf(entry));
        event.present(entry.path("presentation").toString());
        inform(event, entry);
        event.changeStatus(EventStatus.PUBLISHED);
        return event;
    }
}
