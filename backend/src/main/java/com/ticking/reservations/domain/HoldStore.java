package com.ticking.reservations.domain;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class HoldStore {

    private static final String SELECT_HOLD =
            "select id, user_id, event_id, performance_id, idempotency_key, status, expires_at, "
                    + "in_payment from holds ";

    private final JdbcClient jdbc;

    /** Serializes the transactions that use the same name until they commit. */
    public void lock(String name) {
        jdbc.sql("select pg_advisory_xact_lock(hashtextextended(?, 0))")
                .param(name)
                .query((row, index) -> 0)
                .list();
    }

    public Optional<Hold> find(UUID id) {
        return jdbc.sql(SELECT_HOLD + "where id = ?").param(id).query(this::map).optional();
    }

    /** Locks the hold until the transaction ends, so it cannot expire or be released meanwhile. */
    public Optional<Hold> findForUpdate(UUID id) {
        return jdbc.sql(SELECT_HOLD + "where id = ? for update").param(id).query(this::map).optional();
    }

    public Optional<Hold> findByKey(UUID userId, String idempotencyKey) {
        return jdbc.sql(SELECT_HOLD + "where user_id = ? and idempotency_key = ?")
                .params(userId, idempotencyKey)
                .query(this::map)
                .optional();
    }

    public Optional<Hold> findActive(UUID userId, UUID performanceId) {
        return jdbc.sql(SELECT_HOLD
                        + "where user_id = ? and performance_id = ? and status = 'ACTIVE' and expires_at > now()")
                .params(userId, performanceId)
                .query(this::map)
                .optional();
    }

    public void insert(
            UUID id, UUID userId, UUID eventId, UUID performanceId, String idempotencyKey, Instant expiresAt) {
        jdbc.sql("""
                        insert into holds (id, user_id, event_id, performance_id, idempotency_key, expires_at)
                        values (?, ?, ?, ?, ?, ?)
                        """)
                .params(id, userId, eventId, performanceId, idempotencyKey, Timestamp.from(expiresAt))
                .update();
    }

    /** Returns false when someone else already has the seat. */
    public boolean claim(UUID eventId, UUID performanceId, UUID holdId, ClaimedSeat seat) {
        return jdbc.sql("""
                        insert into seat_claims (event_id, performance_id, seat_id, hold_id, sector_id,
                            zone_id, sector_name, row_label, seat_number, gate, price)
                        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        on conflict (performance_id, seat_id) do nothing
                        """)
                        .params(eventId, performanceId, seat.seatId(), holdId, seat.sectorId(), seat.zoneId(), seat.sectorName(), seat.row(),
                                seat.number(), seat.gate(), seat.price())
                        .update()
                == 1;
    }

    /** Frees the seats of a hold that was not sold. Does nothing otherwise. */
    public void release(UUID holdId) {
        int released = jdbc.sql("update holds set status = 'RELEASED' where id = ? and status = 'ACTIVE'")
                .param(holdId)
                .update();
        if (released == 1) {
            jdbc.sql("delete from seat_claims where hold_id = ?").param(holdId).update();
        }
    }

    /** Frees the seats of every expired hold of a performance. */
    public void releaseExpired(UUID performanceId) {
        jdbc.sql("""
                        with expired as (
                            update holds set status = 'RELEASED'
                            where performance_id = ? and status = 'ACTIVE' and expires_at <= now()
                            returning id
                        )
                        delete from seat_claims where hold_id in (select id from expired)
                        """)
                .param(performanceId)
                .update();
    }

    public void markSold(UUID holdId) {
        jdbc.sql("update holds set status = 'SOLD', in_payment = false where id = ?").param(holdId).update();
    }

    public void setPayment(UUID holdId, boolean inPayment, Instant expiresAt) {
        jdbc.sql("update holds set in_payment = ?, expires_at = ? where id = ? and status = 'ACTIVE'")
                .params(inPayment, Timestamp.from(expiresAt), holdId)
                .update();
    }

    /** Puts the seats of a sold hold back on sale, after a refund. */
    public void cancelSale(UUID holdId) {
        int cancelled = jdbc.sql("update holds set status = 'RELEASED' where id = ? and status = 'SOLD'")
                .param(holdId)
                .update();
        if (cancelled == 1) {
            jdbc.sql("delete from seat_claims where hold_id = ?").param(holdId).update();
        }
    }

    public int soldPlaces(UUID performanceId) {
        return jdbc.sql("""
                        select count(*) from seat_claims c join holds h on h.id = c.hold_id
                        where c.performance_id = ? and h.status = 'SOLD'
                        """)
                .param(performanceId)
                .query(Integer.class)
                .single();
    }

    /** Seats nobody else can take: sold, or held by another user and not expired. */
    public Set<String> takenSeatIds(UUID performanceId, UUID viewerId) {
        return new HashSet<>(jdbc.sql("""
                        select c.seat_id from seat_claims c join holds h on h.id = c.hold_id
                        where c.performance_id = ?
                          and (h.status = 'SOLD'
                               or (h.status = 'ACTIVE' and h.expires_at > now()
                                   and h.user_id is distinct from cast(? as uuid)))
                        """)
                .params(performanceId, viewerId == null ? null : viewerId.toString())
                .query(String.class)
                .list());
    }

    /** Price zone by seat, of those sold or held; {@code unknown} stands for an unrecorded zone. */
    public Map<String, String> takenPlaces(UUID performanceId, String unknown) {
        Map<String, String> places = new HashMap<>();
        jdbc.sql("""
                        select c.seat_id, coalesce(c.zone_id, ?) as zone_id
                        from seat_claims c join holds h on h.id = c.hold_id
                        where c.performance_id = ?
                          and (h.status = 'SOLD' or (h.status = 'ACTIVE' and h.expires_at > now()))
                        """)
                .params(unknown, performanceId)
                .query((row, index) -> places.put(row.getString("seat_id"), row.getString("zone_id")))
                .list();
        return places;
    }

    /** How many places of a performance a user already bought and keeps. */
    public int boughtBy(UUID userId, UUID performanceId) {
        return jdbc.sql("""
                        select count(*) from seat_claims c join holds h on h.id = c.hold_id
                        where h.user_id = ? and c.performance_id = ? and h.status = 'SOLD'
                        """)
                .params(userId, performanceId)
                .query(Integer.class)
                .single();
    }

    /** Frees every active hold of a performance that is not being paid. */
    public void releaseUnpaid(UUID performanceId) {
        jdbc.sql("""
                        with released as (
                            update holds set status = 'RELEASED'
                            where performance_id = ? and status = 'ACTIVE' and not in_payment
                            returning id
                        )
                        delete from seat_claims where hold_id in (select id from released)
                        """)
                .param(performanceId)
                .update();
    }

    private List<ClaimedSeat> seatsOf(UUID holdId) {
        return jdbc.sql("""
                        select seat_id, sector_id, zone_id, sector_name, row_label, seat_number, gate, price
                        from seat_claims where hold_id = ? order by seat_id
                        """)
                .param(holdId)
                .query((row, index) -> new ClaimedSeat(
                        row.getString("seat_id"),
                        row.getString("sector_id"),
                        row.getString("zone_id"),
                        row.getString("sector_name"),
                        row.getString("row_label"),
                        row.getObject("seat_number", Integer.class),
                        row.getString("gate"),
                        row.getLong("price")))
                .list();
    }

    private Hold map(ResultSet row, int index) throws SQLException {
        UUID id = row.getObject("id", UUID.class);
        return new Hold(
                id,
                row.getObject("user_id", UUID.class),
                row.getObject("event_id", UUID.class),
                row.getObject("performance_id", UUID.class),
                row.getString("idempotency_key"),
                Hold.Status.valueOf(row.getString("status")),
                row.getTimestamp("expires_at").toInstant(),
                row.getBoolean("in_payment"),
                seatsOf(id));
    }
}
