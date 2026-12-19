package com.ticking.orders.domain;

import com.ticking.orders.api.OrderEvents;
import com.ticking.payments.api.PaymentGateway;
import com.ticking.payments.api.PaymentUnavailableException;
import com.ticking.payments.api.PaymentUpdates;
import com.ticking.queue.api.QueueGate;
import com.ticking.reservations.api.SeatHolds;
import com.ticking.ticketing.api.TicketIssuer;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The only place where a payment changes an order. The checkout, the webhook and the
 * reconciliation job all come here, in any order and as many times as they like: each change
 * happens with the order locked and only from a state that allows it.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OrderPayments implements PaymentUpdates {

    private final OrderStore orders;
    private final SeatHolds holds;
    private final TicketIssuer tickets;
    private final RefundTasks refunds;
    private final ObjectProvider<PaymentGateway> gateway;
    private final ApplicationEventPublisher published;
    private final TransactionTemplate transaction;
    private final QueueGate queue;

    @Override
    @Transactional
    public void apply(PaymentGateway.Payment payment) {
        Order order = orders.findForUpdate(payment.orderId()).orElse(null);
        if (order == null || !matches(order, payment)) {
            return;
        }
        switch (payment.status()) {
            case APPROVED -> approve(order, payment);
            case PENDING -> {
                if (order.isAwaitingPayment()) {
                    orders.markAwaiting(order.id(), payment.id(), payment.detail());
                }
            }
            case REJECTED, CANCELLED -> {
                if (order.isAwaitingPayment()) {
                    reject(order, payment.id(), payment.detail());
                }
            }
            case REFUNDED -> returned(order, payment);
        }
    }

    /** Gives up on an attempt that produced no payment, keeping the hold for another one. */
    @Transactional
    public void abandon(UUID orderId, String detail) {
        orders.findForUpdate(orderId)
                .filter(order -> order.status() == Order.Status.PAYMENT_PENDING && order.payment().id() == null)
                .ifPresent(order -> reject(order, null, detail));
    }

    @Override
    public void settle(UUID orderId) {
        Order order = orders.find(orderId).orElse(null);
        if (order == null || order.status() != Order.Status.REFUND_PENDING || !giveBack(order)) {
            return;
        }
        transaction.executeWithoutResult(status -> orders.findForUpdate(orderId)
                .filter(current -> current.status() == Order.Status.REFUND_PENDING)
                .ifPresent(this::refunded));
    }

    /** False if it could not be done now; the reconciliation job tries again. */
    private boolean giveBack(Order order) {
        String provider = order.payment().provider();
        // Simulated orders never moved money.
        if ("simulated".equals(provider) || order.payment().id() == null) {
            return true;
        }
        PaymentGateway payments = gateway.getIfAvailable();
        if (payments == null || !payments.provider().equals(provider)) {
            log.warn("Cannot refund order {}: {} is not configured", order.id(), provider);
            return false;
        }
        try {
            payments.refund(order.organizationId(), order.payment().id(), order.total());
            return true;
        } catch (PaymentUnavailableException exception) {
            log.warn("Could not refund order {}: {}", order.id(), exception.getMessage());
            return false;
        }
    }

    private void approve(Order order, PaymentGateway.Payment payment) {
        boolean undecided = order.isAwaitingPayment() || order.status() == Order.Status.REJECTED;
        if (!undecided) {
            return;
        }
        // A newer attempt for the same hold already has the seats, or nobody does any more.
        boolean taken = order.status() == Order.Status.REJECTED
                && orders.findByHold(order.holdId()).isPresent();
        if (taken || !holds.lockClaimed(order.holdId())) {
            orders.markRefundPending(order.id(), payment.id(), Order.RefundReason.LATE);
            return;
        }
        if (refunds.isCancelled(order.performanceId())) {
            holds.release(order.holdId());
            orders.markRefundPending(order.id(), payment.id(), Order.RefundReason.CANCELLED);
            return;
        }
        holds.sell(order.holdId());
        queue.completed(order.userId(), order.performanceId());
        orders.markPaid(order.id(), payment.id(), payment.detail());
        tickets.issue(paidOrder(order));
        published.publishEvent(new OrderEvents.Paid(OrderService.receipt(order)));
    }

    /**
     * A payment rejected after being in process releases the seats. One rejected right away
     * keeps them until the hold's own time, so the buyer can try another card.
     */
    private void reject(Order order, String paymentId, String detail) {
        orders.markRejected(order.id(), paymentId, detail);
        if (order.payment().awaitingSince() != null) {
            holds.release(order.holdId());
        } else {
            holds.stopPayment(order.holdId(), order.expiresAt());
        }
    }

    /** The money went back outside TICKING: a refund from their site, or a chargeback. */
    private void returned(Order order, PaymentGateway.Payment payment) {
        switch (order.status()) {
            case PAID -> {
                tickets.voidReturnedTickets(order.id());
                holds.cancelSale(order.holdId());
                refunded(order);
            }
            case REFUND_PENDING -> refunded(order);
            case PENDING, PAYMENT_PENDING -> reject(order, payment.id(), payment.detail());
            default -> {
                // Rejected and refunded orders have nothing left to undo.
            }
        }
    }

    private void refunded(Order order) {
        orders.markRefunded(order.id());
        published.publishEvent(order.payment().refundReason() == Order.RefundReason.LATE
                ? new OrderEvents.LateRefunded(OrderService.receipt(order))
                : new OrderEvents.Refunded(OrderService.receipt(order)));
    }

    private static boolean matches(Order order, PaymentGateway.Payment payment) {
        // A payment only counts for the orders of the account it was read from.
        if (order.organizationId() != null
                && payment.sellerId() != null
                && !order.organizationId().equals(payment.sellerId())) {
            log.warn("Ignored a payment of another seller for order {}", order.id());
            return false;
        }
        if (payment.amount() != order.total()) {
            log.warn("Ignored a payment whose amount is not the total of order {}", order.id());
            return false;
        }
        String known = order.payment().id();
        if (known != null && !known.equals(payment.id())) {
            log.warn("Ignored a second payment for order {}", order.id());
            return false;
        }
        return true;
    }

    private static TicketIssuer.PaidOrder paidOrder(Order order) {
        return new TicketIssuer.PaidOrder(
                order.id(),
                order.userId(),
                order.eventId(),
                order.performanceId(),
                order.buyerEmail(),
                order.eventName(),
                order.venueLabel(),
                order.startsAt(),
                order.lines().stream()
                        .map(line -> new TicketIssuer.Seat(line.seatId(), line.sectorName(), line.row(),
                                line.number(), line.gate(), line.price()))
                        .toList());
    }
}
