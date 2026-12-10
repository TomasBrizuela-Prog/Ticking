package com.ticking.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.ticking.ApiTest;
import com.ticking.auth.domain.OrganizationStore;
import com.ticking.auth.domain.Role;
import com.ticking.auth.domain.User;
import com.ticking.catalog.domain.Event;
import com.ticking.catalog.domain.EventRepository;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Producer A and producer B each own one event; one staff member is assigned to A's. */
class OwnershipTests extends ApiTest {

    @Autowired
    private OrganizationStore organizations;

    @Autowired
    private EventRepository events;

    private User producerA;
    private User producerB;
    private User staff;
    private Event eventA;
    private Event eventB;

    @BeforeEach
    void createTwoProducersWithOneEventEach() {
        producerA = createUser(Role.PRODUCER);
        producerB = createUser(Role.PRODUCER);
        staff = createUser(Role.STAFF);
        eventA = eventOwnedBy(producerA);
        eventB = eventOwnedBy(producerB);
        organizations.assignStaff(staff.getId(), eventA.getId());
    }

    private Event eventOwnedBy(User producer) {
        UUID organization = UUID.randomUUID();
        organizations.createOrganization(organization, "Organization " + organization);
        organizations.addMember(organization, producer.getId());
        return events.save(
                new Event(UUID.randomUUID(), organization, "Original name", "Venue", Instant.now()));
    }

    private void rename(Event event, User user, int expectedStatus) throws Exception {
        mockMvc.perform(authorized(
                        json(patch("/api/producer/events/{id}", event.getId()), Map.of("name", "Renamed")),
                        signIn(user)))
                .andExpect(status().is(expectedStatus));
    }

    private String storedName(Event event) {
        return events.findById(event.getId()).orElseThrow().getName();
    }

    @Test
    void aProducerEditsTheirOwnEvent() throws Exception {
        rename(eventA, producerA, 200);

        assertThat(storedName(eventA)).isEqualTo("Renamed");
    }

    @Test
    void aProducerCannotEditAnotherProducersEvent() throws Exception {
        rename(eventB, producerA, 403);

        assertThat(storedName(eventB)).isEqualTo("Original name");
    }

    @Test
    void aProducerOnlySeesTheirOwnEvents() throws Exception {
        mockMvc.perform(authorized(get("/api/producer/events"), signIn(producerA)))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(eventA.getId().toString()));
    }

    @Test
    void anAdminEditsAnyEvent() throws Exception {
        rename(eventB, createUser(Role.ADMIN), 200);
    }

    @Test
    void aCustomerCannotEditEvents() throws Exception {
        rename(eventA, createUser(), 403);
    }

    @Test
    void anUnknownEventIsNotRevealedToProducers() throws Exception {
        mockMvc.perform(authorized(
                        json(patch("/api/producer/events/{id}", UUID.randomUUID()), Map.of("name", "x")),
                        signIn(producerA)))
                .andExpect(status().isForbidden());
    }

    @Test
    void staffOnlyReachTheEventsTheyAreAssignedTo() throws Exception {
        Session session = signIn(staff);

        mockMvc.perform(authorized(get("/api/staff/events/{id}", eventA.getId()), session))
                .andExpect(status().isOk());
        mockMvc.perform(authorized(get("/api/staff/events/{id}", eventB.getId()), session))
                .andExpect(status().isForbidden());
        mockMvc.perform(authorized(get("/api/staff/events"), session))
                .andExpect(jsonPath("$.length()").value(1));
    }
}
