package com.ticking.orders.domain;

import com.ticking.shared.api.AuditLog;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Flags money that has waited too long in a pending state: an order whose payment is in process
 * or whose refund is not made, and refunds that stay queued. Each one is flagged once, with a
 * warning in the log and an entry in the audit log that admins can read. It changes nothing else.
 */
@Slf4j
@Service
public class StuckOrders {

    private final JdbcClient jdbc;
    private final AuditLog audit;
    private final TransactionTemplate transaction;
    private final Duration after;
    private final CancelledSales sales;

    StuckOrders(
            JdbcClient jdbc,
            AuditLog audit,
            TransactionTemplate transaction,
            CancelledSales sales,
            @Value("${ticking.orders.stuck-after}") Duration after) {
        this.jdbc = jdbc;
        this.audit = audit;
        this.transaction = transaction;
        this.sales = sales;
        this.after = after;
    }

    @Scheduled(
            fixedDelayString = "${ticking.orders.stuck-check-interval}",
            initialDelayString = "${ticking.orders.stuck-check-interval}")
    public void check() {
        sales.sweep();
        Instant limit = Instant.now().minus(after);
        // Flagged in the statement that selects them, so two instances never flag the same one.
        transaction.executeWithoutResult(status -> {
            List<Stuck> found = new ArrayList<>();
            found.addAll(jdbc.sql("""
                            update orders set stuck_flagged_at = now()
                            where stuck_flagged_at is null and (
                                (status = 'PAYMENT_PENDING' and payment_started_at < :limit)
                                or (status = 'REFUND_PENDING' and refund_pending_at < :limit))
                            returning id, status
                            """)
                    .param("limit", java.sql.Timestamp.from(limit))
                    .query((row, index) -> new Stuck(
                            row.getObject("id", UUID.class), "order is " + row.getString("status")))
                    .list());
            found.addAll(jdbc.sql("""
                            update refund_tasks set stuck_flagged_at = now()
                            where stuck_flagged_at is null and done_at is null and created_at < :limit
                            returning order_id, coalesce(payment_id, 'the order''s own payment') as payment
                            """)
                    .param("limit", java.sql.Timestamp.from(limit))
                    .query((row, index) -> new Stuck(
                            row.getObject("order_id", UUID.class), "refund of " + row.getString("payment")))
                    .list());
            found.forEach(this::flag);
        });
    }

    private void flag(Stuck stuck) {
        log.warn("Order {} is stuck for more than {}: {}", stuck.orderId(), after, stuck.what());
        audit.record(new AuditLog.Entry(
                null, AuditLog.Action.ORDER_STUCK, "order", stuck.orderId(), stuck.what() + " for over " + after));
    }

    private record Stuck(UUID orderId, String what) {}
}
