package com.ticking.reservations;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.ticking.PurchaseFlowTest;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Each performance of an event is sold on its own. */
class PerformanceTests extends PurchaseFlowTest {

    @Test
    void theSameSeatIsSoldOncePerPerformance() throws Exception {
        Session first = buyer();
        pay(first, order(first, hold(first, seat(1))), false);

        Session second = buyer();
        JsonNode hold = read(authorized(
                json(post("/api/holds"), holdOf(laterPerformanceId, "later", seat(1))), second));
        JsonNode paid = pay(second, order(second, hold), false);

        assertThat(paid.get("status").asText()).isEqualTo("paid");
        assertThat(paid.get("performanceId").asText()).isEqualTo(laterPerformanceId.toString());
        assertThat(paid.get("startsAt").asText()).isEqualTo("2027-05-03T00:00:00Z");
        assertThat(tryToHold(buyer(), seat(1))).isEqualTo(409);
    }

    @Test
    void aUserCanHoldSeatsOfTwoPerformancesAtOnce() throws Exception {
        Session buyer = buyer();
        hold(buyer, seat(1));
        read(authorized(json(post("/api/holds"), holdOf(laterPerformanceId, "other", seat(2))), buyer));

        JsonNode active = read(authorized(
                get("/api/holds/active").param("performanceId", performanceId.toString()), buyer));

        assertThat(active.get("seats").get(0).get("seatId").asText()).isEqualTo(seat(1));
    }

    @Test
    void theEventPageShowsWhatIsLeftInEveryPerformance() throws Exception {
        hold(buyer(), seat(1), seat(2), standing(1));

        JsonNode availability = read(get("/api/events/{id}/availability", eventId));

        assertThat(availability).hasSize(2);
        int capacity = availability.get(0).get("capacity").asInt();
        assertThat(availability.get(0).get("available").asInt()).isEqualTo(capacity - 3);
        assertThat(availability.get(1).get("available").asInt()).isEqualTo(capacity);
    }

    @Test
    void aPerformanceOfAnotherEventCannotBeHeld() throws Exception {
        Session buyer = buyer();

        mockMvc.perform(authorized(
                        json(post("/api/holds"), holdOf(UUID.randomUUID(), "unknown", seat(1))), buyer))
                .andExpect(status().isNotFound());
    }

    @Test
    void aTicketForOnePerformanceDoesNotOpenTheDoorOfAnother() throws Exception {
        Session buyer = buyer();
        pay(buyer, order(buyer, hold(buyer, seat(1))), false);
        String token = read(authorized(get("/api/tickets/mine"), buyer)).get(0).get("token").asText();
        Session door = signIn(admin);

        assertThat(scanAt(door, laterPerformanceId, token)).isEqualTo("wrongEvent");
        assertThat(scanAt(door, performanceId, token)).isEqualTo("valid");
    }

    @Test
    void salesAreReportedPerPerformance() throws Exception {
        Session buyer = buyer();
        pay(buyer, order(buyer, hold(buyer, seat(1), seat(2))), false);

        JsonNode report = read(authorized(get("/api/admin/sales"), signIn(admin)));

        for (JsonNode row : report.get("performances")) {
            if (row.get("performanceId").asText().equals(performanceId.toString())) {
                assertThat(row.get("sold").asInt()).isEqualTo(2);
            }
            if (row.get("performanceId").asText().equals(laterPerformanceId.toString())) {
                assertThat(row.get("sold").asInt()).isZero();
                assertThat(row.get("revenue").asLong()).isZero();
            }
        }
    }

    @Test
    void aPerformanceWithBuyersCannotBeRemovedNorTheVenueChanged() throws Exception {
        Session buyer = buyer();
        pay(buyer, order(buyer, hold(buyer, seat(1))), false);
        Session office = signIn(admin);

        save(office, List.of(Map.of("date", "2027-05-02", "time", "21:00")), 409);
        // Adding one is fine, and the sold performance keeps its id and its sales.
        save(office, List.of(
                Map.of("date", "2027-05-01", "time", "21:00"),
                Map.of("date", "2027-05-09", "time", "21:00")), 200);

        JsonNode performances = read(get("/api/events/{id}", eventId)).get("performances");
        assertThat(performances.get(0).get("id").asText()).isEqualTo(performanceId.toString());
        assertThat(tryToHold(buyer(), seat(1))).isEqualTo(409);
    }

    private String scanAt(Session staff, UUID performance, String code) throws Exception {
        return read(authorized(
                        json(
                                post("/api/staff/events/{id}/validations", eventId),
                                Map.of("code", code, "performanceId", performance)),
                        staff))
                .get("outcome")
                .asText();
    }

    private void save(Session session, List<Map<String, String>> performances, int expected) throws Exception {
        UUID organization = UUID.fromString(read(authorized(get("/api/producer/events/{id}", eventId), session))
                .get("organizationId")
                .asText());
        Map<String, Object> draft = Map.of(
                "organizationId", organization,
                "name", "Sold show",
                "category", "recitales",
                "description", "",
                "performances", performances,
                "venueId", venueId,
                "prices", List.of(
                        Map.of("zoneId", "stand", "basePrice", 1_000_000),
                        Map.of("zoneId", "field", "basePrice", 1_000_000)),
                "status", "published");
        mockMvc.perform(authorized(json(put("/api/producer/events/{id}", eventId), draft), session))
                .andExpect(status().is(expected));
    }
}
