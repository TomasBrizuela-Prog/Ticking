package com.ticking.reservations.domain;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Collection;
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
    private final TakenSeatsCache cache;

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
        cache.evictAfterCommit(performanceId);
    }

    /** Returns false when someone else already has the seat. */
    public boolean claim(UUID eventId, UUID performanceId, UUID holdId, ClaimedSeat seat) {
        cache.evictAfterCommit(performanceId);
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
        List<UUID> released = jdbc.sql(
                        "update holds set status = 'RELEASED' where id = ? and status = 'ACTIVE' returning performance_id")
                .param(holdId)
                .query(UUID.class)
                .list();
        if (!released.isEmpty()) {
            jdbc.sql("delete from seat_claims where hold_id = ?").param(holdId).update();
            released.forEach(cache::evictAfterCommit);
        }
    }

    /** Frees the seats of every expired hold, of all performances. Run by a job. */
    public void releaseAllExpired() {
        List<UUID> performances = jdbc.sql("""
                        with expired as (
                            update holds set status = 'RELEASED'
                            where status = 'ACTIVE' and expires_at <= now()
                            returning id, performance_id
                        ), cleared as (
                            delete from seat_claims where hold_id in (select id from expired)
                        )
                        select distinct performance_id from expired
                        """)
                .query(UUID.class)
                .list();
        performances.forEach(cache::evictAfterCommit);
    }

    /** Ends the expired hold that a buyer still has for a performance, which would block their new one. */
    public void releaseExpiredOf(UUID userId, UUID performanceId) {
        int released = jdbc.sql("""
                        with expired as (
                            update holds set status = 'RELEASED'
                            where user_id = ? and performance_id = ? and status = 'ACTIVE' and expires_at <= now()
                            returning id
                        )
                        delete from seat_claims where hold_id in (select id from expired)
                        """)
                .params(userId, performanceId)
                .update();
        if (released > 0) {
            cache.evictAfterCommit(performanceId);
        }
    }

    /**
     * Ends the expired holds that still have any of these places, so a new hold can take them
     * without waiting for the job. Holds that are paid or sold are never touched.
     */
    public void releaseExpiredAmong(UUID performanceId, Collection<String> seatIds) {
        if (seatIds.isEmpty()) {
            return;
        }
        int released = jdbc.sql("""
                        with expired as (
                            update holds set status = 'RELEASED'
                            where status = 'ACTIVE' and expires_at <= now() and id in (
                                select hold_id from seat_claims
                                where performance_id = :performance and seat_id in (:seats))
                            returning id
                        )
                        delete from seat_claims where hold_id in (select id from expired)
                        """)
                .param("performance", performanceId)
                .param("seats", seatIds)
                .update();
        if (released > 0) {
            cache.evictAfterCommit(performanceId);
        }
    }

    public void markSold(UUID holdId) {
        jdbc.sql("update holds set status = 'SOLD', in_payment = false where id = ? returning performance_id")
                .param(holdId)
                .query(UUID.class)
                .list()
                .forEach(cache::evictAfterCommit);
    }

    public void setPayment(UUID holdId, boolean inPayment, Instant expiresAt) {
        jdbc.sql("update holds set in_payment = ?, expires_at = ? where id = ? and status = 'ACTIVE'")
                .params(inPayment, Timestamp.from(expiresAt), holdId)
                .update();
    }

    /** Puts the seats of a sold hold back on sale, after a refund. */
    public void cancelSale(UUID holdId) {
        List<UUID> cancelled = jdbc.sql(
                        "update holds set status = 'RELEASED' where id = ? and status = 'SOLD' returning performance_id")
                .param(holdId)
                .query(UUID.class)
                .list();
        if (!cancelled.isEmpty()) {
            jdbc.sql("delete from seat_claims where hold_id = ?").param(holdId).update();
            cancelled.forEach(cache::evictAfterCommit);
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

    /** What is taken now, with who holds it: the seat map and the counts are drawn from it. */
    public List<TakenSeatsCache.Taken> takenClaims(UUID performanceId) {
        return jdbc.sql("""
                        select c.seat_id, case when h.status = 'ACTIVE' then h.user_id end as holder,
                               case when h.status = 'ACTIVE' then h.expires_at end as expires_at
                        from seat_claims c join holds h on h.id = c.hold_id
                        where c.performance_id = ?
                          and (h.status = 'SOLD' or (h.status = 'ACTIVE' and h.expires_at > now()))
                        """)
                .param(performanceId)
                .query((row, index) -> new TakenSeatsCache.Taken(
                        row.getString("seat_id"),
                        row.getObject("holder", UUID.class),
                        row.getTimestamp("expires_at") == null ? null : row.getTimestamp("expires_at").toInstant()))
                .list();
    }

    /**
     * Seats nobody else can take: sold, or held by another user and not expired. Read from the
     * cache for what is shown; {@link #takenSeatIdsNow} for anything that decides.
     */
    public Set<String> takenSeatIds(UUID performanceId, UUID viewerId) {
        Instant now = Instant.now();
        Set<String> taken = new HashSet<>();
        for (TakenSeatsCache.Taken claim : cache.taken(performanceId, () -> takenClaims(performanceId))) {
            boolean expired = claim.expiresAt() != null && !claim.expiresAt().isAfter(now);
            boolean own = claim.holder() != null && claim.holder().equals(viewerId);
            if (!expired && !own) {
                taken.add(claim.seatId());
            }
        }
        return taken;
    }

    /** Seats nobody else can take, read from the database. Used where the answer decides something. */
    public Set<String> takenSeatIdsNow(UUID performanceId, UUID viewerId) {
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
        cache.evictAfterCommit(performanceId);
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
