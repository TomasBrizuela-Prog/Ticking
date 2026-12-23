package com.ticking.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.ticking.PurchaseFlowTest;
import com.ticking.auth.domain.Role;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** What the public site lists: filters, pages, date rules, ranking and curation. */
class PublicCatalogTests extends PurchaseFlowTest {

    private static final LocalDate TODAY = LocalDate.now(ZoneId.of("America/Argentina/Buenos_Aires"));

    /** Part of every name, so the events of other tests stay out of the assertions. */
    private final String marker = "m" + UUID.randomUUID().toString().replace("-", "");

    private Session session;
    private UUID organization;

    @BeforeEach
    void signInAsAdmin() throws Exception {
        session = signIn(admin);
        organization = UUID.randomUUID();
        organizations.createOrganization(organization, "Organization " + organization);
    }

    @Test
    void listsOnePageAtATimeSoonestFirst() throws Exception {
        create("Third", "recitales", 1_000_000, TODAY.plusDays(30));
        create("First", "recitales", 1_000_000, TODAY.plusDays(10));
        create("Second", "recitales", 1_000_000, TODAY.plusDays(20));

        JsonNode first = list(Map.of("size", "2"));
        JsonNode second = list(Map.of("size", "2", "page", "1"));

        assertThat(first.get("total").asLong()).isEqualTo(3);
        assertThat(names(first)).containsExactly("First", "Second");
        assertThat(names(second)).containsExactly("Third");
    }

    @Test
    void filtersByTextCategoryDatesAndPrice() throws Exception {
        create("Canción", "recitales", 1_000_000, TODAY.plusDays(10));
        create("Final", "deportes", 5_000_000, TODAY.plusDays(40));

        assertThat(names(list(Map.of("category", "deportes")))).containsExactly("Final");
        assertThat(names(list(Map.of("to", TODAY.plusDays(15).toString())))).containsExactly("Canción");
        assertThat(names(list(Map.of("from", TODAY.plusDays(15).toString())))).containsExactly("Final");
        // The cheapest final price of each: $11,000 and $55,000.
        assertThat(names(list(Map.of("maxPrice", "1100000")))).containsExactly("Canción");
        assertThat(names(list(Map.of("minPrice", "1100001")))).containsExactly("Final");
        assertThat(names(list(Map.of("city", "Mendoza")))).isEmpty();
        // Accents do not matter.
        assertThat(names(list(Map.of("text", "cancion " + marker)))).containsExactly("Canción");
    }

    @Test
    void finishedEventsAndPastPerformancesAreNotPublic() throws Exception {
        UUID finished = create("Finished", "recitales", 1_000_000, TODAY.minusDays(1));
        UUID running = create("Running", "recitales", 1_000_000, TODAY.minusDays(1), TODAY.plusDays(5));

        assertThat(names(list(Map.of()))).containsExactly("Running");
        mockMvc.perform(get("/api/events/{id}", finished)).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/events/{id}/availability", finished)).andExpect(status().isNotFound());
        assertThat(read(get("/api/events/{id}", running)).get("performances")).hasSize(1);
        assertThat(read(get("/api/events/{id}/availability", running))).hasSize(1);
    }

    @Test
    void thisWeekIsTheNextSevenDaysInTheCity() throws Exception {
        create("Soon", "recitales", 1_000_000, TODAY.plusDays(2));
        create("Later", "recitales", 1_000_000, TODAY.plusDays(20));

        assertThat(marked(read(get("/api/events/this-week").param("city", "Córdoba"))))
                .containsExactly("Soon");
        assertThat(marked(read(get("/api/events/this-week").param("city", "Mendoza")))).isEmpty();
    }

    @Test
    void theRankingFollowsTheTicketsSoldAndFallsBackToTheNewest() throws Exception {
        // The ranking is global and the database is shared with other test classes: their sales
        // would fill the list, so they are moved out of the ranking window first.
        takeOtherSalesOutOfTheRankingWindow();
        UUID newest = create("Newest", "recitales", 1_000_000, TODAY.plusDays(10));

        assertThat(ids(read(get("/api/events/most-searched")))).contains(newest.toString());

        // The event of the purchase flow sells more than anything any other test buys.
        for (UUID performance : List.of(performanceId, laterPerformanceId)) {
            Session buyer = buyer();
            JsonNode hold = read(authorized(
                    json(post("/api/holds"), holdOf(performance, "ranking-" + performance,
                            seat(1), seat(2), seat(3), seat(4), seat(5), seat(6), seat(7), seat(8))),
                    buyer));
            pay(buyer, order(buyer, hold), false);
        }

        // Only the relative order of the two events this test controls matters.
        List<String> ranking = ids(read(get("/api/events/most-searched")));
        assertThat(ranking).contains(eventId.toString(), newest.toString());
        assertThat(ranking.indexOf(eventId.toString())).isLessThan(ranking.indexOf(newest.toString()));
    }

    /** Sales of events this class does not own stop counting for the ranking of the last two weeks. */
    private void takeOtherSalesOutOfTheRankingWindow() {
        jdbc.sql("update orders set paid_at = paid_at - interval '60 days' where status = 'PAID' and event_id <> ?")
                .param(eventId)
                .update();
    }

    @Test
    void anAdminPicksAndOrdersTheFeaturedEvents() throws Exception {
        UUID one = create("One", "recitales", 1_000_000, TODAY.plusDays(10));
        UUID two = create("Two", "recitales", 1_000_000, TODAY.plusDays(20));
        UUID past = create("Past", "recitales", 1_000_000, TODAY.minusDays(3));

        feature(session, 200, two, one);
        assertThat(ids(read(get("/api/events/featured")))).containsExactly(two.toString(), one.toString());
        feature(session, 200, one);
        assertThat(ids(read(get("/api/events/featured")))).containsExactly(one.toString());
        feature(session, 422, past);
        feature(session, 422, one, one);

        feature(session, 200);
        // Without picks the home still has something to show.
        assertThat(read(get("/api/events/featured"))).isNotEmpty();
    }

    @Test
    void onlyAdminsCurateTheHomePage() throws Exception {
        for (Role role : List.of(Role.CUSTOMER, Role.PRODUCER, Role.STAFF)) {
            Session other = signIn(createUser(role));
            feature(other, 403);
            mockMvc.perform(authorized(get("/api/admin/home/featured"), other)).andExpect(status().isForbidden());
        }
        mockMvc.perform(get("/api/admin/home/featured")).andExpect(status().isUnauthorized());
    }

    private void feature(Session who, int expected, UUID... events) throws Exception {
        mockMvc.perform(authorized(
                        json(put("/api/admin/home/featured"), Map.of("eventIds", Arrays.asList(events))), who))
                .andExpect(status().is(expected));
    }

    private UUID create(String name, String category, long basePrice, LocalDate... days) throws Exception {
        UUID id = UUID.randomUUID();
        Map<String, Object> draft = new HashMap<>();
        draft.put("organizationId", organization);
        draft.put("name", name + " " + marker);
        draft.put("category", category);
        draft.put("description", "");
        draft.put("performances", Stream.of(days)
                .map(day -> Map.of("date", day.toString(), "time", "21:00"))
                .toList());
        draft.put("venueId", venueId);
        draft.put("prices", List.of(
                Map.of("zoneId", "stand", "basePrice", basePrice),
                Map.of("zoneId", "field", "basePrice", basePrice)));
        draft.put("status", "published");
        mockMvc.perform(authorized(json(put("/api/producer/events/{id}", id), draft), session))
                .andExpect(status().isOk());
        return id;
    }

    /** The events of this test that match the filters. */
    private JsonNode list(Map<String, String> filters) throws Exception {
        var request = get("/api/events").param("size", filters.getOrDefault("size", "50"));
        filters.forEach((name, value) -> {
            if (!name.equals("size")) {
                request.param(name, value);
            }
        });
        if (!filters.containsKey("text")) {
            request.param("text", marker);
        }
        return read(request);
    }

    private List<String> names(JsonNode page) {
        return marked(page.get("items"));
    }

    private List<String> marked(JsonNode events) {
        List<String> names = new ArrayList<>();
        events.forEach(event -> {
            String name = event.get("name").asText();
            if (name.endsWith(marker)) {
                names.add(name.substring(0, name.length() - marker.length() - 1));
            }
        });
        return names;
    }

    private static List<String> ids(JsonNode events) {
        List<String> ids = new ArrayList<>();
        events.forEach(event -> ids.add(event.get("id").asText()));
        return ids;
    }
}
