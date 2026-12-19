package com.ticking;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.ticking.auth.domain.OrganizationStore;
import com.ticking.auth.domain.Role;
import com.ticking.auth.domain.User;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** A published event with a few seats, and the steps of buying them. */
public abstract class PurchaseFlowTest extends ApiTest {


    protected static final long FINAL_PRICE = 1_100_000;
    protected static final int STANDING_CAPACITY = 3;

    @Autowired
    protected OrganizationStore organizations;

    @Autowired
    protected JdbcClient jdbc;

    protected final String venueId = "arena-" + UUID.randomUUID();
    protected User admin;
    protected UUID eventId;
    /** The first and second performance of the event. */
    protected UUID performanceId;
    protected UUID laterPerformanceId;

    @BeforeEach
    void publishAnEvent() throws Exception {
        admin = createUser(Role.ADMIN);
        UUID organization = UUID.randomUUID();
        organizations.createOrganization(organization, "Organization " + organization);
        Session session = signIn(admin);
        mockMvc.perform(authorized(json(put("/api/admin/venues/{id}", venueId), venue()), session))
                .andExpect(status().isOk());
        eventId = publish(session, organization);
        JsonNode performances = read(get("/api/events/{id}", eventId)).get("performances");
        performanceId = UUID.fromString(performances.get(0).get("id").asText());
        laterPerformanceId = UUID.fromString(performances.get(1).get("id").asText());
    }

    /** A small bowl: one numbered sector and a standing field. */
    protected static Map<String, Object> venue() {
        return Map.of(
                "city", "Córdoba",
                "spec", Map.of(
                        "name", "Test Arena",
                        "generator", "bowl",
                        "zones", List.of(Map.of("id", "stand", "name", "Stand"), Map.of("id", "field", "name", "Field")),
                        "stage", Map.of("gap", List.of(150, 210)),
                        "aisles", Map.of("everyDegrees", 360, "widthDegrees", 0),
                        "tiers", List.of(Map.of("seatSlots", 36)),
                        "sectors", List.of(Map.of(
                                "id", "north", "name", "North stand", "zoneId", "stand", "gate", "B",
                                "tiers", List.of(0), "arcs", List.of(List.of(0, 100)), "firstRow", 1)),
                        "field", Map.of(
                                "sectorId", "pitch", "name", "Pitch", "zoneId", "field", "gate", "A",
                                "capacity", STANDING_CAPACITY)));
    }

    protected UUID publish(Session session, UUID organization) throws Exception {
        UUID id = UUID.randomUUID();
        Map<String, Object> draft = Map.of(
                "organizationId", organization,
                "name", "Sold show",
                "category", "recitales",
                "description", "",
                "performances", List.of(
                        Map.of("date", "2027-05-01", "time", "21:00"),
                        Map.of("date", "2027-05-02", "time", "21:00")),
                "venueId", venueId,
                "prices", List.of(
                        Map.of("zoneId", "stand", "basePrice", 1_000_000),
                        Map.of("zoneId", "field", "basePrice", 1_000_000)),
                "status", "published");
        mockMvc.perform(authorized(json(put("/api/producer/events/{id}", id), draft), session))
                .andExpect(status().isOk());
        return id;
    }

    protected String seat(int number) {
        return venueId + ":north:1:" + number;
    }

    /** Stands for one standing place in a request: {@link #holdOf} counts them. */
    protected String standing(int place) {
        return "standing:" + place;
    }

    protected Map<String, Object> holdOf(String key, String... seatIds) {
        return holdOf(performanceId, key, seatIds);
    }

    protected Map<String, Object> holdOf(UUID performance, String key, String... places) {
        List<String> seats = Stream.of(places).filter(place -> !place.startsWith("standing:")).toList();
        int quantity = places.length - seats.size();
        return Map.of(
                "eventId", eventId,
                "performanceId", performance,
                "seats", seats,
                "standing", quantity == 0 ? List.of() : List.of(Map.of("zoneId", "field", "quantity", quantity)),
                "idempotencyKey", key);
    }

    protected JsonNode hold(Session buyer, String... seatIds) throws Exception {
        return read(authorized(json(post("/api/holds"), holdOf(UUID.randomUUID().toString(), seatIds)), buyer));
    }

    protected int tryToHold(Session buyer, String... seatIds) throws Exception {
        return mockMvc.perform(
                        authorized(json(post("/api/holds"), holdOf(UUID.randomUUID().toString(), seatIds)), buyer))
                .andReturn()
                .getResponse()
                .getStatus();
    }

    protected JsonNode order(Session buyer, JsonNode hold) throws Exception {
        return read(authorized(json(post("/api/orders"), Map.of("holdId", hold.get("id").asText())), buyer));
    }

    protected JsonNode pay(Session buyer, JsonNode order, boolean reject) throws Exception {
        return read(authorized(
                json(
                        post("/api/orders/{id}/payment", order.get("id").asText()),
                        Map.of("buyerEmail", "buyer@example.com", "simulatedOutcome", reject ? "rejected" : "approved")),
                buyer));
    }

    protected JsonNode read(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request)
            throws Exception {
        String body = mockMvc.perform(request)
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return objectMapper.readTree(body);
    }

    protected Session buyer() throws Exception {
        return signIn(createUser());
    }

    protected void refund(Session session, JsonNode order, int expected) throws Exception {
        mockMvc.perform(authorized(post("/api/admin/orders/{id}/refund", order.get("id").asText()), session))
                .andExpect(status().is(expected));
    }

    protected String scan(Session staff, UUID event, String code) throws Exception {
        return read(authorized(json(post("/api/staff/events/{id}/validations", event), Map.of("code", code)), staff))
                .get("outcome")
                .asText();
    }
}
