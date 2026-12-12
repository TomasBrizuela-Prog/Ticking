package com.ticking.ticketing.domain;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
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
                   price, buyer_email, event_name, venue_label, starts_at, used_at, voided_at
            from tickets
            """;

    private final JdbcClient jdbc;

    public void insert(Ticket ticket) {
        jdbc.sql("""
                        insert into tickets (id, order_id, user_id, event_id, performance_id, seat_id,
                            sector_name, row_label, seat_number, gate, price, buyer_email, event_name,
                            venue_label, starts_at)
                        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """)
                .params(ticket.id(), ticket.orderId(), ticket.userId(), ticket.eventId(), ticket.performanceId(),
                        ticket.seatId(),
                        ticket.sectorName(), ticket.row(), ticket.number(), ticket.gate(), ticket.price(),
                        ticket.buyerEmail(), ticket.eventName(), ticket.venueLabel(),
                        Timestamp.from(ticket.startsAt()))
                .update();
    }

    public List<Ticket> findByUser(UUID userId) {
        return jdbc.sql(SELECT + "where user_id = ? and voided_at is null order by starts_at, sector_name, row_label, seat_number")
                .param(userId)
                .query(TicketStore::map)
                .list();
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
        return jdbc.sql("update tickets set used_at = now(), used_by = ? where id = ? and used_at is null and voided_at is null")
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
                voidedAt != null);
    }
}
