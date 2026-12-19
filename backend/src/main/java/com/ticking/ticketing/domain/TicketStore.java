package com.ticking.ticketing.domain;

import com.ticking.ticketing.api.TicketEvents;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class TicketStore {

    private static final String SELECT = """
            select id, order_id, user_id, event_id, performance_id, seat_id, sector_name, row_label, seat_number, gate,
                   price, buyer_email, event_name, venue_label, starts_at, used_at, voided_at, cancelled_at,
                   transferred_from
            from tickets
            """;

    private final JdbcClient jdbc;

    public void insert(Ticket ticket) {
        jdbc.sql("""
                        insert into tickets (id, order_id, user_id, event_id, performance_id, seat_id,
                            sector_name, row_label, seat_number, gate, price, buyer_email, event_name,
                            venue_label, starts_at, transferred_from)
                        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """)
                .params(ticket.id(), ticket.orderId(), ticket.userId(), ticket.eventId(), ticket.performanceId(),
                        ticket.seatId(),
                        ticket.sectorName(), ticket.row(), ticket.number(), ticket.gate(), ticket.price(),
                        ticket.buyerEmail(), ticket.eventName(), ticket.venueLabel(),
                        Timestamp.from(ticket.startsAt()), ticket.transferredFrom())
                .update();
    }

    public List<Ticket> findByUser(UUID userId) {
        return jdbc.sql(SELECT + "where user_id = ? and voided_at is null order by starts_at, sector_name, row_label, seat_number")
                .param(userId)
                .query(TicketStore::map)
                .list();
    }

    public Optional<Ticket> findForUpdate(UUID id) {
        return jdbc.sql(SELECT + "where id = ? for update").param(id).query(TicketStore::map).optional();
    }

    public void voidOne(UUID id) {
        jdbc.sql("update tickets set voided_at = now() where id = ? and voided_at is null").param(id).update();
    }

    public void cancelPerformance(UUID performanceId) {
        jdbc.sql("update tickets set cancelled_at = now() where performance_id = ? and cancelled_at is null")
                .param(performanceId)
                .update();
    }

    public void reschedule(UUID performanceId, Instant startsAt) {
        jdbc.sql("update tickets set starts_at = ? where performance_id = ?")
                .params(Timestamp.from(startsAt), performanceId)
                .update();
    }

    /** Who holds a valid ticket of the performance that was passed to them. */
    public List<TicketEvents.Holder> transferredHolders(UUID performanceId) {
        return jdbc.sql("""
                        select distinct order_id, buyer_email, event_name, venue_label, starts_at from tickets
                        where performance_id = ? and transferred_from is not null
                            and voided_at is null and cancelled_at is null
                        """)
                .param(performanceId)
                .query((row, index) -> new TicketEvents.Holder(
                        row.getObject("order_id", UUID.class),
                        performanceId,
                        row.getString("buyer_email"),
                        row.getString("event_name"),
                        row.getString("venue_label"),
                        row.getTimestamp("starts_at").toInstant()))
                .list();
    }

    /** Whether every ticket of the order is still valid, unused and in the hands of that user. */
    public boolean allStillWith(UUID orderId, UUID userId) {
        return jdbc.sql("""
                        select not exists (
                            select 1 from tickets
                            where order_id = ? and (used_at is not null or (voided_at is null and user_id <> ?)))
                        """)
                .params(orderId, userId)
                .query(Boolean.class)
                .single();
    }

    /** The tickets of an order that still let someone in. */
    public List<Ticket> findValidByOrder(UUID orderId) {
        return jdbc.sql(SELECT + "where order_id = ? and voided_at is null order by sector_name, row_label, seat_number")
                .param(orderId)
                .query(TicketStore::map)
                .list();
    }

    public Optional<Ticket> find(UUID id) {
        return jdbc.sql(SELECT + "where id = ?").param(id).query(TicketStore::map).optional();
    }

    /** Marks the ticket as used. Returns false if it already was, even by a simultaneous scan. */
    public boolean use(UUID id, UUID staffId) {
        return jdbc.sql("update tickets set used_at = now(), used_by = ? where id = ? and used_at is null and voided_at is null and cancelled_at is null")
                        .params(staffId, id)
                        .update()
                == 1;
    }

    /** Locks the tickets of an order until the transaction ends, and says if any was used. */
    public boolean anyUsed(UUID orderId) {
        return jdbc.sql("select used_at is not null from tickets where order_id = ? for update")
                .param(orderId)
                .query(Boolean.class)
                .list()
                .contains(true);
    }

    public void voidOrder(UUID orderId) {
        jdbc.sql("update tickets set voided_at = now() where order_id = ? and voided_at is null")
                .param(orderId)
                .update();
    }

    private static Ticket map(ResultSet row, int index) throws SQLException {
        Timestamp usedAt = row.getTimestamp("used_at");
        Timestamp voidedAt = row.getTimestamp("voided_at");
        return new Ticket(
                row.getObject("id", UUID.class),
                row.getObject("order_id", UUID.class),
                row.getObject("user_id", UUID.class),
                row.getObject("event_id", UUID.class),
                row.getObject("performance_id", UUID.class),
                row.getString("seat_id"),
                row.getString("sector_name"),
                row.getString("row_label"),
                row.getObject("seat_number", Integer.class),
                row.getString("gate"),
                row.getLong("price"),
                row.getString("buyer_email"),
                row.getString("event_name"),
                row.getString("venue_label"),
                row.getTimestamp("starts_at").toInstant(),
                usedAt == null ? null : usedAt.toInstant(),
                voidedAt != null,
                row.getTimestamp("cancelled_at") != null,
                row.getObject("transferred_from", UUID.class));
    }
}
