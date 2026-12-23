package com.ticking.orders.domain;

import com.ticking.shared.api.Schedulers;
import com.ticking.reservations.api.SeatHolds;
import com.ticking.shared.api.AuditLog;
import com.ticking.ticketing.api.TicketIssuer;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Refunds queued orders, one transaction each, so it can stop at any point and carry on later.
 * Each order voids its tickets and frees its seats first, and then the money goes back.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class RefundQueue {

    private final RefundTasks tasks;
    private final OrderStore orders;
    private final OrderPayments payments;
    private final SeatHolds holds;
    private final TicketIssuer tickets;
    private final AuditLog audit;
    private final TransactionTemplate transaction;

    @Scheduled(
            scheduler = Schedulers.PROVIDER,
            fixedDelayString = "${ticking.payments.refund-interval}",
            initialDelayString = "${ticking.payments.refund-interval}")
    public void run() {
        tasks.due().forEach(this::process);
        tasks.dueOverpayments(null).forEach(payments::giveBackOverpayment);
    }

    /** A failure only delays its own order. */
    public void process(UUID orderId) {
        try {
            transaction.executeWithoutResult(status -> tasks.lock(orderId).ifPresent(this::apply));
            payments.settle(orderId);
        } catch (RuntimeException failure) {
            log.warn("Could not refund order {}: {}", orderId, failure.getMessage());
            tasks.postpone(orderId);
        }
    }

    private void apply(RefundTasks.Task task) {
        Order order = orders.findForUpdate(task.orderId()).orElseThrow();
        if (order.status() == Order.Status.PAYMENT_PENDING) {
            // Its payment is not decided yet: an approved one is refunded as it arrives.
            tasks.postpone(order.id());
            return;
        }
        if (order.status() == Order.Status.PAID) {
            tickets.voidReturnedTickets(order.id());
            holds.cancelSale(order.holdId());
            orders.markRefundPending(order.id(), order.payment().id(), task.reason());
            audit.record(new AuditLog.Entry(
                    task.requestedBy(),
                    AuditLog.Action.ORDER_REFUNDED,
                    "order",
                    order.id(),
                    task.reason().name()));
        }
        tasks.done(order.id());
    }
}
