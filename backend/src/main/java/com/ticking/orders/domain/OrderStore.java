package com.ticking.orders.domain;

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
public class OrderStore {

    private static final String SELECT = """
            select id, user_id, event_id, performance_id, hold_id, status, total, service_fee, buyer_email,
                   event_name, venue_label, starts_at, expires_at, payment_provider, payment_id,
                   payment_detail, payment_started_at, awaiting_since, refund_reason, organization_id, refund_until
            from orders
            """;

    private final JdbcClient jdbc;

    /** Does nothing if the hold already has an order that can still be paid or was paid. */
    public void insert(Order order) {
        int inserted = jdbc.sql("""
                        insert into orders (id, user_id, event_id, performance_id, hold_id, total, service_fee,
                            event_name, venue_label, starts_at, expires_at, organization_id)
                        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        on conflict (hold_id) where status in ('PENDING', 'PAYMENT_PENDING', 'PAID') do nothing
                        """)
                .params(order.id(), order.userId(), order.eventId(), order.performanceId(), order.holdId(),
                        order.total(), order.serviceFee(), order.eventName(), order.venueLabel(),
                        Timestamp.from(order.startsAt()), Timestamp.from(order.expiresAt()), order.organizationId())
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

    /** Locks the order, so everything that changes it happens one after the other. */
    public Optional<Order> findForUpdate(UUID id) {
        return jdbc.sql(SELECT + "where id = ? for update").param(id).query(this::map).optional();
    }

    /** The order of the hold that was not rejected, if there is one. */
    public Optional<Order> findByHold(UUID holdId) {
        return jdbc.sql(SELECT + "where hold_id = ? and status <> 'REJECTED' order by created_at desc limit 1")
                .param(holdId)
                .query(this::map)
                .optional();
    }

    /** Newest event first. */
    public List<Order> findPaidByUser(UUID userId) {
        return jdbc.sql(SELECT + "where user_id = ? and status = 'PAID' order by starts_at desc, paid_at desc")
                .param(userId)
                .query(this::map)
                .list();
    }

    public List<UUID> findIdsByStatus(Order.Status status) {
        return jdbc.sql("select id from orders where status = ? order by created_at")
                .param(status.name())
                .query(UUID.class)
                .list();
    }

    /** The orders of a performance that took money, or may be taking it. */
    public List<Order> findSoldByPerformance(UUID performanceId) {
        return jdbc.sql(SELECT
                        + "where performance_id = ? and status in ('PAID', 'PAYMENT_PENDING') order by created_at")
                .param(performanceId)
                .query(this::map)
                .list();
    }

    public void reschedule(UUID performanceId, Instant startsAt, Instant refundUntil) {
        jdbc.sql("update orders set starts_at = ? where performance_id = ?")
                .params(Timestamp.from(startsAt), performanceId)
                .update();
        jdbc.sql("update orders set refund_until = ? where performance_id = ? and status = 'PAID'")
                .params(Timestamp.from(refundUntil), performanceId)
                .update();
    }

    public void markPaymentStarted(UUID id, String buyerEmail, String provider) {
        jdbc.sql("""
                        update orders set status = 'PAYMENT_PENDING', buyer_email = ?, payment_provider = ?,
                            payment_started_at = now()
                        where id = ?
                        """)
                .params(buyerEmail, provider, id)
                .update();
    }

    /** The provider answered that it is still deciding. */
    public void markAwaiting(UUID id, String paymentId, String detail) {
        jdbc.sql("""
                        update orders set status = 'PAYMENT_PENDING', payment_id = ?, payment_detail = ?,
                            awaiting_since = coalesce(awaiting_since, now())
                        where id = ?
                        """)
                .params(paymentId, detail, id)
                .update();
    }

    public void markPaid(UUID id, String paymentId, String detail) {
        jdbc.sql("""
                        update orders set status = 'PAID', payment_id = ?, payment_detail = ?, paid_at = now()
                        where id = ?
                        """)
                .params(paymentId, detail, id)
                .update();
    }

    public void markRejected(UUID id, String paymentId, String detail) {
        jdbc.sql("update orders set status = 'REJECTED', payment_id = ?, payment_detail = ? where id = ?")
                .params(paymentId, detail, id)
                .update();
    }

    public void markRefundPending(UUID id, String paymentId, Order.RefundReason reason) {
        jdbc.sql("""
                        update orders set status = 'REFUND_PENDING', payment_id = ?, refund_reason = ?,
                            refund_pending_at = coalesce(refund_pending_at, now()),
                            paid_at = coalesce(paid_at, now())
                        where id = ?
                        """)
                .params(paymentId, reason.name(), id)
                .update();
    }

    /** True if this raised what is recorded as given back. */
    public boolean markPartiallyRefunded(UUID id, long amount) {
        return jdbc.sql("update orders set refunded_amount = ? where id = ? and refunded_amount < ? and ? <= total")
                        .params(amount, id, amount, amount)
                        .update()
                > 0;
    }

    public Optional<UUID> organizationOfPayment(String paymentId) {
        return jdbc.sql("select organization_id from orders where payment_id = ? and organization_id is not null")
                .param(paymentId)
                .query(UUID.class)
                .optional();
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
        String reason = row.getString("refund_reason");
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
                lines,
                new Order.Payment(
                        row.getString("payment_provider"),
                        row.getString("payment_id"),
                        row.getString("payment_detail"),
                        instant(row.getTimestamp("payment_started_at")),
                        instant(row.getTimestamp("awaiting_since")),
                        reason == null ? null : Order.RefundReason.valueOf(reason)),
                row.getObject("organization_id", UUID.class),
                instant(row.getTimestamp("refund_until")));
    }

    private static Instant instant(Timestamp timestamp) {
        return timestamp == null ? null : timestamp.toInstant();
    }
}
