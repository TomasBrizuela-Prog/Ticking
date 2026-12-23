package com.ticking.orders.domain;

import com.ticking.catalog.api.EventChanges;
import com.ticking.orders.api.OrderEvents;
import java.time.Duration;
import java.time.Instant;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.stereotype.Component;

/** What a cancellation or a new date means for the orders of a performance. */
@Component
class EventChangeOrders {

    private final OrderStore orders;
    private final RefundTasks refunds;
    private final CancelledSales sales;
    private final ApplicationEventPublisher published;
    private final Duration refundWindow;

    EventChangeOrders(
            OrderStore orders,
            RefundTasks refunds,
            CancelledSales sales,
            ApplicationEventPublisher published,
            @Value("${ticking.events.reschedule-refund-window}") Duration refundWindow) {
        this.orders = orders;
        this.refunds = refunds;
        this.sales = sales;
        this.published = published;
        this.refundWindow = refundWindow;
    }

    @EventListener
    void on(EventChanges.PerformanceCancelled event) {
        refunds.markCancelled(event.performanceId());
        orders.findSoldByPerformance(event.performanceId()).forEach(order -> {
            refunds.add(order.id(), Order.RefundReason.CANCELLED, event.actorId());
            published.publishEvent(new OrderEvents.Cancelled(OrderService.receipt(order)));
        });
    }

    /** Once the cancellation is committed: anything it did not see is queued too. */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void afterCancellation(EventChanges.PerformanceCancelled event) {
        sales.sweep();
    }

    /** Buyers keep their tickets, and for a while may ask for their money back instead. */
    @EventListener
    void on(EventChanges.PerformanceRescheduled event) {
        Instant window = Instant.now().plus(refundWindow);
        Instant until = window.isBefore(event.newStart()) ? window : event.newStart();
        orders.reschedule(event.performanceId(), event.newStart(), until);
        orders.findSoldByPerformance(event.performanceId()).stream()
                .filter(order -> order.status() == Order.Status.PAID)
                .forEach(order -> published.publishEvent(new OrderEvents.Rescheduled(
                        OrderService.receipt(order), event.previousStart(), until)));
    }
}
