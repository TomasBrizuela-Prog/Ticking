package com.ticking.reservations;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.ticking.PurchaseFlowTest;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;

/** Standing places are asked for by zone and quantity; the server assigns them. */
class StandingPlaceTests extends PurchaseFlowTest {

    @Test
    void aStandingHoldIsDescribedByZoneAndQuantityOnly() throws Exception {
        JsonNode hold = hold(buyer(), standing(1), standing(2));

        assertThat(hold.get("seats")).isEmpty();
        assertThat(hold.get("standing")).hasSize(1);
        assertThat(hold.get("standing").get(0).get("zoneId").asText()).isEqualTo("field");
        assertThat(hold.get("standing").get(0).get("name").asText()).isEqualTo("Pitch");
        assertThat(hold.get("standing").get(0).get("quantity").asInt()).isEqualTo(2);
        assertThat(hold.get("total").asLong()).isEqualTo(2 * FINAL_PRICE);
        assertThat(hold.toString()).doesNotContain(":standing:");
    }

    @Test
    void seatsAndStandingPlacesAreHeldTogether() throws Exception {
        Session buyer = buyer();
        JsonNode hold = hold(buyer, seat(1), standing(1), standing(2));
        JsonNode paid = pay(buyer, order(buyer, hold), false);

        assertThat(paid.get("seats")).hasSize(1);
        assertThat(paid.get("standing").get(0).get("quantity").asInt()).isEqualTo(2);
        assertThat(paid.get("total").asLong()).isEqualTo(3 * FINAL_PRICE);

        JsonNode tickets = read(authorized(get("/api/tickets/mine"), buyer));
        assertThat(tickets).hasSize(3);
        assertThat(tickets.findValues("seatId")).filteredOn(JsonNode::isNull).hasSize(2);
        assertThat(tickets.toString()).doesNotContain(":standing:");

        JsonNode rows = read(authorized(get("/api/admin/orders"), signIn(admin)));
        assertThat(rows.findValuesAsText("places"))
                .contains("Pitch, entrada general × 2; North stand, fila 1, asiento 1");
    }

    @Test
    void theDoorReadsAStandingTicketAsGeneralAdmission() throws Exception {
        Session buyer = buyer();
        pay(buyer, order(buyer, hold(buyer, standing(1))), false);
        String code = read(authorized(get("/api/tickets/mine"), buyer)).get(0).get("token").asText();

        JsonNode scan = read(authorized(
                json(post("/api/staff/events/{id}/validations", eventId), Map.of("code", code)), signIn(admin)));

        assertThat(scan.get("outcome").asText()).isEqualTo("valid");
        assertThat(scan.get("detail").asText()).isEqualTo("Pitch, entrada general");
    }

    @Test
    void simultaneousBuyersNeverExceedTheCapacity() throws Exception {
        int buyers = 10;
        List<Session> sessions = new ArrayList<>();
        for (int i = 0; i < buyers; i++) {
            sessions.add(buyer());
        }
        CountDownLatch start = new CountDownLatch(1);
        List<Integer> statuses = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(buyers)) {
            List<Future<Integer>> attempts = sessions.stream()
                    .map(session -> pool.submit(() -> {
                        start.await();
                        return tryToHold(session, standing(1));
                    }))
                    .toList();
            start.countDown();
            for (Future<Integer> attempt : attempts) {
                statuses.add(attempt.get());
            }
        }

        assertThat(statuses).filteredOn(code -> code == 200).hasSize(STANDING_CAPACITY);
        assertThat(statuses).filteredOn(code -> code == 409).hasSize(buyers - STANDING_CAPACITY);
    }

    @Test
    void repeatingAStandingRequestTakesThePlacesOnce() throws Exception {
        Session buyer = buyer();
        Map<String, Object> request = holdOf("standing-key", standing(1), standing(2));

        JsonNode first = read(authorized(json(post("/api/holds"), request), buyer));
        JsonNode second = read(authorized(json(post("/api/holds"), request), buyer));

        assertThat(second.get("id")).isEqualTo(first.get("id"));
        assertThat(tryToHold(buyer(), standing(1))).isEqualTo(200);
    }

    @Test
    void theLimitCountsSeatsAndStandingPlaces() throws Exception {
        List<Map<String, Object>> invalid = List.of(
                request(List.of(), List.of()),
                request(List.of(), List.of(Map.of("zoneId", "field", "quantity", 21))),
                request(List.of(), List.of(Map.of("zoneId", "field", "quantity", 0))),
                request(
                        List.of(),
                        List.of(Map.of("zoneId", "field", "quantity", 1), Map.of("zoneId", "field", "quantity", 1))));
        for (Map<String, Object> body : invalid) {
            mockMvc.perform(authorized(json(post("/api/holds"), body), buyer())).andExpect(status().isBadRequest());
        }
        // Seats and standing places count together against the event's limit of 8.
        mockMvc.perform(authorized(
                        json(
                                post("/api/holds"),
                                request(List.of(seat(1)), List.of(Map.of("zoneId", "field", "quantity", 8)))),
                        buyer()))
                .andExpect(status().isConflict());
        // A zone without standing room cannot be asked for by quantity.
        mockMvc.perform(authorized(
                        json(
                                post("/api/holds"),
                                request(List.of(), List.of(Map.of("zoneId", "stand", "quantity", 1)))),
                        buyer()))
                .andExpect(status().isConflict());
    }

    @Test
    void availabilityIsReportedByZone() throws Exception {
        hold(buyer(), seat(1), standing(1));

        JsonNode zones = read(get("/api/events/{id}/availability", eventId)).get(0).get("zones");

        assertThat(zones).hasSize(2);
        for (JsonNode zone : zones) {
            assertThat(zone.get("available").asInt()).isEqualTo(zone.get("capacity").asInt() - 1);
            assertThat(zone.get("standing").asBoolean())
                    .isEqualTo(zone.get("zoneId").asText().equals("field"));
        }
    }

    @Test
    void anOpenAirVenueSellsOnlyByQuantity() throws Exception {
        Session session = signIn(admin);
        String field = "open-" + UUID.randomUUID();
        Map<String, Object> venue = Map.of(
                "city", "Córdoba",
                "spec", Map.of(
                        "name", "Open field",
                        "generator", "standing",
                        "zones", List.of(Map.of("id", "general", "name", "General"), Map.of("id", "vip", "name", "VIP")),
                        "areas", List.of(
                                Map.of("sectorId", "general", "name", "General", "zoneId", "general",
                                        "gate", "A", "capacity", 100),
                                Map.of("sectorId", "vip", "name", "VIP", "zoneId", "vip",
                                        "gate", "B", "capacity", 2))));
        mockMvc.perform(authorized(json(put("/api/admin/venues/{id}", field), venue), session))
                .andExpect(status().isOk());
        UUID organization = UUID.randomUUID();
        organizations.createOrganization(organization, "Organization " + organization);
        UUID festival = UUID.randomUUID();
        Map<String, Object> draft = Map.of(
                "organizationId", organization,
                "name", "Open air",
                "category", "festivales",
                "description", "",
                "performances", List.of(Map.of("date", "2027-05-01", "time", "18:00")),
                "venueId", field,
                "prices", List.of(
                        Map.of("zoneId", "general", "basePrice", 1_000_000),
                        Map.of("zoneId", "vip", "basePrice", 2_000_000)),
                "status", "published");
        mockMvc.perform(authorized(json(put("/api/producer/events/{id}", festival), draft), session))
                .andExpect(status().isOk());
        String performance = read(get("/api/events/{id}", festival))
                .get("performances").get(0).get("id").asText();

        JsonNode hold = read(authorized(
                json(post("/api/holds"), Map.of(
                        "eventId", festival,
                        "performanceId", performance,
                        "standing", List.of(
                                Map.of("zoneId", "vip", "quantity", 2), Map.of("zoneId", "general", "quantity", 3)),
                        "idempotencyKey", "open-air")),
                buyer()));

        assertThat(hold.get("total").asLong()).isEqualTo(3 * FINAL_PRICE + 2 * 2 * FINAL_PRICE);
        assertThat(hold.get("standing").findValuesAsText("name")).containsExactlyInAnyOrder("General", "VIP");
    }

    private Map<String, Object> request(List<String> seats, List<Map<String, Object>> standing) {
        return Map.of(
                "eventId", eventId,
                "performanceId", performanceId,
                "seats", seats,
                "standing", standing,
                "idempotencyKey", UUID.randomUUID().toString());
    }
}
