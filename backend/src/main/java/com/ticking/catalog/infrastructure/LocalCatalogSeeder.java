package com.ticking.catalog.infrastructure;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ticking.catalog.domain.Event;
import com.ticking.catalog.domain.EventRepository;
import com.ticking.catalog.domain.EventStatus;
import com.ticking.catalog.domain.ZonePrice;
import java.io.IOException;
import java.io.InputStream;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

/**
 * Sample published events for local development. Artists and teams are real, dates and prices
 * are made up. An event that someone already edited is left alone.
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
                // A draft without a venue is the placeholder earlier versions seeded.
                if (events.findById(id).map(event -> event.getVenueId() == null).orElse(true)) {
                    events.save(toEvent(id, entry));
                }
            }
        }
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
        List<ZonePrice> prices = new ArrayList<>();
        entry.path("prices").forEach(price -> prices.add(new ZonePrice(
                price.path("zoneId").asText(),
                price.path("zoneName").asText(),
                price.path("basePrice").asLong())));
        event.price(prices);
        event.present(entry.path("presentation").toString());
        event.changeStatus(EventStatus.PUBLISHED);
        return event;
    }
}
