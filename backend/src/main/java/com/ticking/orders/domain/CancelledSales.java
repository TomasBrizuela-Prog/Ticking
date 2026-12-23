package com.ticking.orders.domain;

import com.ticking.orders.api.OrderEvents;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Makes sure every sale of a cancelled performance is on its way back to the buyer. The
 * cancellation queues the orders it sees, but a payment approved while it was being written is
 * not on its list: this finds those and queues them. It can run as often as needed.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class CancelledSales {

    private final JdbcClient jdbc;
    private final OrderStore orders;
    private final RefundTasks refunds;
    private final ApplicationEventPublisher published;
    private final TransactionTemplate transaction;

    /** Queues the refund of each order that took money for a cancelled performance and has none; returns how many. */
    public int sweep() {
        List<UUID> missed = jdbc.sql("""
                        select o.id from orders o
                        join cancelled_performances c on c.performance_id = o.performance_id
                        where o.status in ('PAID', 'PAYMENT_PENDING')
                          and not exists (
                              select 1 from refund_tasks t where t.order_id = o.id and t.payment_id is null)
                        order by o.created_at
                        """)
                .query(UUID.class)
                .list();
        int queued = 0;
        for (UUID orderId : missed) {
            try {
                queued += transaction.execute(status -> queue(orderId)) ? 1 : 0;
            } catch (RuntimeException failure) {
                log.warn("Could not queue the refund of order {}: {}", orderId, failure.getMessage());
            }
        }
        if (queued > 0) {
            log.warn("{} sale(s) of cancelled performances were missing from the refund queue", queued);
        }
        return queued;
    }

    private boolean queue(UUID orderId) {
        // Locked, so a payment being decided meanwhile is seen as it is now.
        Order order = orders.findForUpdate(orderId).orElse(null);
        if (order == null || !(order.status() == Order.Status.PAID || order.status() == Order.Status.PAYMENT_PENDING)) {
            return false;
        }
        if (!refunds.addIfMissing(orderId, Order.RefundReason.CANCELLED, null)) {
            return false;
        }
        published.publishEvent(new OrderEvents.Cancelled(OrderService.receipt(order)));
        return true;
    }
}
