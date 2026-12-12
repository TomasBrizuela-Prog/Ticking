package com.ticking.venues.infrastructure;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ticking.venues.domain.Venue;
import com.ticking.venues.domain.VenueStore;
import java.io.IOException;
import java.io.InputStream;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

/**
 * The sample venues of the frontend, for local development. Existing ones are not touched,
 * except when the sample has a newer revision of its model.
 */
@Component
@Profile("local")
@RequiredArgsConstructor
class LocalVenueSeeder implements ApplicationRunner {

    private final VenueStore venues;
    private final ObjectMapper objectMapper;

    @Override
    public void run(ApplicationArguments args) throws IOException {
        try (InputStream file = new ClassPathResource("seed/venues.json").getInputStream()) {
            for (JsonNode entry : objectMapper.readTree(file)) {
                String id = entry.path("id").asText();
                JsonNode spec = entry.path("spec");
                Venue existing = venues.find(id).orElse(null);
                if (existing == null) {
                    venues.save(new Venue(id, spec.path("name").asText(), entry.path("city").asText(), spec));
                } else if (existing.spec().path("revision").asInt() < spec.path("revision").asInt()) {
                    venues.save(new Venue(id, existing.name(), existing.city(), spec));
                }
            }
        }
    }
}
