package com.ticking.reservations;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.ticking.PurchaseFlowTest;
import com.ticking.reservations.domain.ExpiredHolds;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;

/** What the public availability routes show, how long it is kept, and what never depends on it. */
@TestPropertySource(properties = "ticking.reservations.availability-cache-ttl=1h")
class AvailabilityTests extends PurchaseFlowTest {

    @Autowired
    private ExpiredHolds expiredHolds;

    @Test
    void takenSeatsAreKeptUntilThisInstanceChangesThem() throws Exception {
        Session first = buyer();
        hold(first, seat(1));
        assertThat(taken()).contains(seat(1));

        // Another instance frees the seat: this one keeps what it read until it changes something.
        jdbc.sql("delete from seat_claims where seat_id = ?").param(seat(1)).update();
        assertThat(taken()).contains(seat(1));

        hold(buyer(), seat(2));
        assertThat(taken()).contains(seat(2)).doesNotContain(seat(1));
    }

    @Test
    void releasingAHoldIsSeenAtOnce() throws Exception {
        Session buyer = buyer();
        JsonNode held = hold(buyer, seat(3));
        assertThat(taken()).contains(seat(3));

        mockMvc.perform(authorized(
                        org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(
                                "/api/holds/{id}", held.get("id").asText()),
                        buyer))
                .andExpect(status().is2xxSuccessful());

        assertThat(taken()).doesNotContain(seat(3));
    }

    @Test
    void aStaleCacheNeverLetsASeatBeHeldTwice() throws Exception {
        assertThat(taken()).doesNotContain(seat(4));
        // Another instance takes the seat after this one read the map.
        UUID otherHold = UUID.randomUUID();
        jdbc.sql("""
                        insert into holds (id, user_id, event_id, performance_id, idempotency_key, status, expires_at)
                        values (?, ?, ?, ?, ?, 'SOLD', now() + interval '1 day')
                        """)
                .params(otherHold, UUID.randomUUID(), eventId, performanceId, "elsewhere-" + otherHold)
                .update();
        jdbc.sql("""
                        insert into seat_claims (event_id, performance_id, seat_id, hold_id, sector_id, zone_id,
                            sector_name, row_label, seat_number, gate, price)
                        values (?, ?, ?, ?, 'north', 'stand', 'North stand', '1', 4, 'B', 1000000)
                        """)
                .params(eventId, performanceId, seat(4), otherHold)
                .update();

        assertThat(tryToHold(buyer(), seat(4))).isEqualTo(409);
    }

    @Test
    void anExpiredClaimNeverBlocksANewHoldEvenBeforeTheJobRuns() throws Exception {
        Session first = buyer();
        hold(first, seat(5));
        expireHoldsOf(seat(5));

        assertThat(tryToHold(buyer(), seat(5))).isEqualTo(200);
    }

    @Test
    void anExpiredHoldOfTheSameBuyerNeverBlocksTheirNewOne() throws Exception {
        Session buyer = buyer();
        hold(buyer, seat(6));
        expireHoldsOf(seat(6));

        assertThat(tryToHold(buyer, seat(7))).isEqualTo(200);
    }

    @Test
    void anExpiredStandingPlaceIsTakenAgainBeforeTheJobRuns() throws Exception {
        Session first = buyer();
        hold(first, standing(1), standing(2), standing(3));
        jdbc.sql("update holds set expires_at = now() - interval '1 minute' where status = 'ACTIVE' and performance_id = ?")
                .param(performanceId)
                .update();

        assertThat(tryToHold(buyer(), standing(1), standing(2), standing(3))).isEqualTo(200);
    }

    @Test
    void theJobReleasesExpiredHoldsAndTheirSeats() throws Exception {
        Session buyer = buyer();
        hold(buyer, seat(8), seat(9));
        expireHoldsOf(seat(8));

        expiredHolds.release();

        assertThat(jdbc.sql("select count(*) from seat_claims where seat_id in (?, ?)")
                        .params(seat(8), seat(9))
                        .query(Integer.class)
                        .single())
                .isZero();
        assertThat(jdbc.sql("select count(*) from holds where status = 'ACTIVE' and expires_at <= now()")
                        .query(Integer.class)
                        .single())
                .isZero();
    }

    @Test
    void theLayoutOfAVenueIsCachedAndRevalidatedWithAnEtag() throws Exception {
        String etag = mockMvc.perform(get("/api/venues/{id}", venueId))
                .andExpect(status().isOk())
                .andExpect(header().exists("ETag"))
                .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("max-age=")))
                .andReturn()
                .getResponse()
                .getHeader("ETag");

        mockMvc.perform(get("/api/venues/{id}", venueId).header("If-None-Match", etag))
                .andExpect(status().isNotModified());
    }

    private java.util.List<String> taken() throws Exception {
        JsonNode inventory = read(get("/api/events/{id}/inventory", eventId).param("performanceId", performanceId.toString()));
        return asList(inventory.get("soldSeatIds"));
    }

    private static java.util.List<String> asList(JsonNode array) {
        java.util.List<String> values = new java.util.ArrayList<>();
        array.forEach(value -> values.add(value.asText()));
        return values;
    }

    /** Moves the hold that has the seat past its end, as time would. */
    private void expireHoldsOf(String seatId) {
        jdbc.sql("""
                        update holds set expires_at = now() - interval '1 minute'
                        where id in (select hold_id from seat_claims where seat_id = ?)
                        """)
                .param(seatId)
                .update();
    }
}
