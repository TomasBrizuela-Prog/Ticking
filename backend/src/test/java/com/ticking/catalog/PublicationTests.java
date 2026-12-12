package com.ticking.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.ticking.ApiTest;
import com.ticking.auth.domain.OrganizationStore;
import com.ticking.auth.domain.Role;
import com.ticking.auth.domain.User;
import com.ticking.catalog.domain.EventRepository;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** From a venue to a published event with its door staff. */
class PublicationTests extends ApiTest {

    @Autowired
    private OrganizationStore organizations;

    @Autowired
    private EventRepository events;

    private final String venueId = "hall-" + UUID.randomUUID();
    private User admin;
    private User producer;

    @BeforeEach
    void createAVenueAndAProducer() throws Exception {
        admin = createUser(Role.ADMIN);
        producer = createUser(Role.PRODUCER);
        UUID organization = UUID.randomUUID();
        organizations.createOrganization(organization, "Organization " + organization);
        organizations.addMember(organization, producer.getId());
        mockMvc.perform(authorized(json(put("/api/admin/venues/{id}", venueId), venue()), signIn(admin)))
                .andExpect(status().isOk());
    }

    private static Map<String, Object> venue() {
        return Map.of(
                "city", "Córdoba",
                "spec", Map.of(
                        "name", "Test Hall",
                        "generator", "theatre",
                        "zones", List.of(Map.of("id", "front", "name", "Front"), Map.of("id", "back", "name", "Back"))));
    }

    private Map<String, Object> draft(String status, long backPrice) {
        Map<String, Object> draft = new HashMap<>();
        draft.put("name", "My show");
        draft.put("category", "teatro");
        draft.put("description", "A show");
        draft.put("performances", List.of(Map.of("date", "2027-05-01", "time", "21:00")));
        draft.put("venueId", venueId);
        draft.put("prices", List.of(
                Map.of("zoneId", "front", "basePrice", 2_000_000),
                Map.of("zoneId", "back", "basePrice", backPrice)));
        draft.put("status", status);
        return draft;
    }

    private void save(UUID id, Map<String, Object> draft, User user, int expected) throws Exception {
        mockMvc.perform(authorized(json(put("/api/producer/events/{id}", id), draft), signIn(user)))
                .andExpect(status().is(expected));
    }

    @Test
    void aPublishedEventIsPublicWithFinalPrices() throws Exception {
        UUID id = UUID.randomUUID();

        save(id, draft("published", 1_000_000), producer, 200);

        mockMvc.perform(get("/api/events/{id}", id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.venueName").value("Test Hall"))
                .andExpect(jsonPath("$.city").value("Córdoba"))
                // 21:00 in Argentina is midnight UTC.
                .andExpect(jsonPath("$.performances[0].startsAt").value("2027-05-02T00:00:00Z"))
                .andExpect(jsonPath("$.prices[0].zoneName").value("Back"))
                .andExpect(jsonPath("$.prices[0].price").value(1_100_000));
    }

    @Test
    void aDraftIsOnlyVisibleToItsOrganizer() throws Exception {
        UUID id = UUID.randomUUID();
        save(id, draft("draft", 0), producer, 200);

        mockMvc.perform(get("/api/events/{id}", id)).andExpect(status().isNotFound());
        mockMvc.perform(authorized(get("/api/producer/events/{id}", id), signIn(producer)))
                .andExpect(jsonPath("$.performances[0].time").value("21:00"))
                .andExpect(jsonPath("$.status").value("draft"));
    }

    @Test
    void anEventWithoutEveryPriceCannotBePublished() throws Exception {
        UUID id = UUID.randomUUID();

        save(id, draft("published", 0), producer, 422);

        assertThat(events.findById(id)).isEmpty();
    }

    @Test
    void savingTheSameEventTwiceKeepsOneEvent() throws Exception {
        UUID id = UUID.randomUUID();
        long before = events.count();

        save(id, draft("published", 1_000_000), producer, 200);
        save(id, draft("published", 1_000_000), producer, 200);

        assertThat(events.count()).isEqualTo(before + 1);
    }

    @Test
    void anotherProducerCannotOverwriteTheEvent() throws Exception {
        UUID id = UUID.randomUUID();
        save(id, draft("published", 1_000_000), producer, 200);

        save(id, draft("draft", 0), createUser(Role.PRODUCER), 403);
    }

    @Test
    void aProducerCannotCreateEventsForAnotherOrganization() throws Exception {
        UUID other = UUID.randomUUID();
        organizations.createOrganization(other, "Organization " + other);
        Map<String, Object> draft = draft("draft", 0);
        draft.put("organizationId", other);

        save(UUID.randomUUID(), draft, producer, 403);
    }

    @Test
    void onlyAnAdminSavesVenues() throws Exception {
        mockMvc.perform(authorized(json(put("/api/admin/venues/{id}", venueId), venue()), signIn(producer)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/venues/{id}", venueId))
                .andExpect(jsonPath("$.spec.name").value("Test Hall"));
    }

    @Test
    void theProducerAssignsAndRemovesDoorStaff() throws Exception {
        UUID id = UUID.randomUUID();
        save(id, draft("published", 1_000_000), producer, 200);
        User staff = createUser(Role.STAFF);
        Session session = signIn(producer);
        Map<String, String> body = Map.of("email", staff.getEmail());

        mockMvc.perform(authorized(json(put("/api/producer/events/{id}/staff", id), body), session))
                .andExpect(jsonPath("$.length()").value(1));
        mockMvc.perform(authorized(get("/api/staff/events"), signIn(staff)))
                .andExpect(jsonPath("$[0].id").value(id.toString()));

        mockMvc.perform(authorized(delete("/api/producer/events/{id}/staff/{user}", id, staff.getId()), session))
                .andExpect(status().isNoContent());
        mockMvc.perform(authorized(get("/api/staff/events"), signIn(staff)))
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void onlyStaffAccountsCanWorkADoor() throws Exception {
        UUID id = UUID.randomUUID();
        save(id, draft("draft", 0), producer, 200);
        Map<String, String> body = Map.of("email", createUser().getEmail());

        mockMvc.perform(authorized(json(put("/api/producer/events/{id}/staff", id), body), signIn(producer)))
                .andExpect(status().isUnprocessableEntity());
    }

    @Test
    void anAdminCreatesAnOrganizationAndItsMemberBecomesAProducer() throws Exception {
        UUID organization = UUID.randomUUID();
        User user = createUser();
        Session session = signIn(admin);

        mockMvc.perform(authorized(
                        json(put("/api/admin/organizations/{id}", organization), Map.of("name", "New " + organization)),
                        session))
                .andExpect(status().isNoContent());
        mockMvc.perform(authorized(
                        json(put("/api/admin/organizations/{id}/members", organization),
                                Map.of("email", user.getEmail())),
                        session))
                .andExpect(status().isNoContent());

        assertThat(users.findById(user.getId()).orElseThrow().getRoles()).contains(Role.PRODUCER);
        assertThat(organizations.organizationIdsOf(user.getId())).containsExactly(organization);
    }

    @Test
    void aProducerCannotManageOrganizations() throws Exception {
        mockMvc.perform(authorized(get("/api/admin/organizations"), signIn(producer)))
                .andExpect(status().isForbidden());
    }
}
