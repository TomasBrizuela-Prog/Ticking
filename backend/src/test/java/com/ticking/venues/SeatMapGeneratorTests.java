package com.ticking.venues;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ticking.venues.api.SeatMap;
import com.ticking.venues.domain.SeatMapGenerator;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

/**
 * The server must sell exactly the seats the browser draws. {@code seat-maps.json} holds what the
 * frontend generator produces for every sample venue: seat id, zone, sector and gate.
 */
class SeatMapGeneratorTests {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void producesTheSameSeatsAsTheFrontendGenerator() throws IOException, NoSuchAlgorithmException {
        Map<String, JsonNode> specs = new HashMap<>();
        read("seed/venues.json").forEach(venue -> specs.put(venue.path("id").asText(), venue.path("spec")));

        for (JsonNode expected : read("seat-maps.json")) {
            String id = expected.path("id").asText();
            SeatMap seatMap = SeatMapGenerator.generate(id, specs.get(id));
            String listed = seatMap.seats().stream()
                    .map(seat -> String.join("|", seat.id(), seat.zoneId(), seat.sectorName(), seat.gate()))
                    .sorted()
                    .collect(Collectors.joining("\n"));
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(listed.getBytes(StandardCharsets.UTF_8));

            assertThat(seatMap.seats()).as(id).hasSize(expected.path("seats").asInt());
            assertThat(HexFormat.of().formatHex(digest)).as(id).isEqualTo(expected.path("sha256").asText());
        }
    }

    private JsonNode read(String resource) throws IOException {
        try (InputStream file = new ClassPathResource(resource).getInputStream()) {
            return objectMapper.readTree(file);
        }
    }
}
