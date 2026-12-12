package com.ticking.orders.domain;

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
public class OrderStore {

    private static final String SELECT = """
            select id, user_id, event_id, performance_id, hold_id, status, total, service_fee, buyer_email, event_name,
                   venue_label, starts_at, expires_at
            from orders
            """;

    private final JdbcClient jdbc;

    /** Does nothing if the hold already has an order. */
    public void insert(Order order) {
        int inserted = jdbc.sql("""
                        insert into orders (id, user_id, event_id, performance_id, hold_id, total, service_fee,
                            event_name, venue_label, starts_at, expires_at)
                        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        on conflict (hold_id) do nothing
                        """)
                .params(order.id(), order.userId(), order.eventId(), order.performanceId(), order.holdId(),
                        order.total(),
                        order.serviceFee(), order.eventName(), order.venueLabel(),
                        Timestamp.from(order.startsAt()), Timestamp.from(order.expiresAt()))
                .update();
        if (inserted == 0) {
            return;
        }
        for (Order.Line line : order.lines()) {
            jdbc.sql("""
                            insert into order_lines
                                (order_id, seat_id, sector_name, row_label, seat_number, gate, price)
                            values (?, ?, ?, ?, ?, ?, ?)
                            """)
                    .params(order.id(), line.seatId(), line.sectorName(), line.row(), line.number(), line.gate(),
                            line.price())
                    .update();
        }
    }

    public Optional<Order> find(UUID id) {
        return jdbc.sql(SELECT + "where id = ?").param(id).query(this::map).optional();
    }

    /** Locks the order, so two simultaneous payments are handled one after the other. */
    public Optional<Order> findForUpdate(UUID id) {
        return jdbc.sql(SELECT + "where id = ? for update").param(id).query(this::map).optional();
    }

    public Optional<Order> findByHold(UUID holdId) {
        return jdbc.sql(SELECT + "where hold_id = ?").param(holdId).query(this::map).optional();
    }

    /** Newest event first. */
    public List<Order> findPaidByUser(UUID userId) {
        return jdbc.sql(SELECT + "where user_id = ? and status = 'PAID' order by starts_at desc, paid_at desc")
                .param(userId)
                .query(this::map)
                .list();
    }

    public void markPaid(UUID id, String buyerEmail) {
        jdbc.sql("update orders set status = 'PAID', buyer_email = ?, paid_at = now() where id = ?")
                .params(buyerEmail, id)
                .update();
    }

    public void markRejected(UUID id) {
        jdbc.sql("update orders set status = 'REJECTED' where id = ?").param(id).update();
    }

    public void markRefunded(UUID id) {
        jdbc.sql("update orders set status = 'REFUNDED', refunded_at = now() where id = ?")
                .param(id)
                .update();
    }

    private Order map(ResultSet row, int index) throws SQLException {
        UUID id = row.getObject("id", UUID.class);
        List<Order.Line> lines = jdbc.sql("""
                        select seat_id, sector_name, row_label, seat_number, gate, price
                        from order_lines where order_id = ? order by seat_id
                        """)
                .param(id)
                .query((line, number) -> new Order.Line(
                        line.getString("seat_id"),
                        line.getString("sector_name"),
                        line.getString("row_label"),
                        line.getObject("seat_number", Integer.class),
                        line.getString("gate"),
                        line.getLong("price")))
                .list();
        return new Order(
                id,
                row.getObject("user_id", UUID.class),
                row.getObject("event_id", UUID.class),
                row.getObject("performance_id", UUID.class),
                row.getObject("hold_id", UUID.class),
                Order.Status.valueOf(row.getString("status")),
                row.getLong("total"),
                row.getLong("service_fee"),
                row.getString("buyer_email"),
                row.getString("event_name"),
                row.getString("venue_label"),
                row.getTimestamp("starts_at").toInstant(),
                row.getTimestamp("expires_at").toInstant(),
                lines);
    }
}
