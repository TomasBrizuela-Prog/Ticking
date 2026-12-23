package com.ticking.orders.domain;

import com.ticking.orders.api.OrderEvents;
import com.ticking.payments.api.PaymentGateway;
import com.ticking.payments.api.PaymentUnavailableException;
import com.ticking.payments.api.PaymentUpdates;
import com.ticking.queue.api.QueueGate;
import com.ticking.shared.api.AuditLog;
import com.ticking.reservations.api.SeatHolds;
import com.ticking.ticketing.api.TicketIssuer;
import java.util.Optional;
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
    private final AuditLog audit;

    @Override
    @Transactional
    public boolean apply(PaymentGateway.Payment payment) {
        Order order = orders.findForUpdate(payment.orderId()).orElse(null);
        if (order == null || isOfAnotherSeller(order, payment)) {
            return false;
        }
        if (!isTheOrdersPayment(order, payment)) {
            // Money that arrived and does not pay this order goes back; the order is left as it is.
            if (payment.status() == PaymentGateway.Status.APPROVED) {
                overpaid(order, payment);
                return true;
            }
            log.warn("Ignored payment {} that does not match order {}", payment.id(), order.id());
            return false;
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
            case PARTIALLY_REFUNDED -> {
                // Approved at the provider and then partly given back: it is still a sale.
                approve(order, payment);
                partlyReturned(order, payment);
            }
        }
        return true;
    }

    @Override
    public Optional<UUID> sellerOf(String paymentId) {
        return orders.organizationOfPayment(paymentId);
    }

    /** Queues the refund of a payment that does not pay its order, once, and says so in the audit log. */
    private void overpaid(Order order, PaymentGateway.Payment payment) {
        if (!refunds.addOverpayment(order.id(), payment.id(), payment.amount())) {
            return;
        }
        log.warn("Payment {} does not pay order {} (amount {} against {}): queued to be refunded",
                payment.id(), order.id(), payment.amount(), order.total());
        audit.record(new AuditLog.Entry(
                null,
                AuditLog.Action.OVERPAYMENT_DETECTED,
                "order",
                order.id(),
                "payment " + payment.id() + ", " + payment.amount() + " cents against " + order.total()));
    }

    /** What went back at the provider is recorded; tickets and seats stay as they are. */
    private void partlyReturned(Order order, PaymentGateway.Payment payment) {
        if (orders.markPartiallyRefunded(order.id(), payment.refundedAmount())) {
            audit.record(new AuditLog.Entry(
                    null,
                    AuditLog.Action.PAYMENT_PARTIALLY_REFUNDED,
                    "order",
                    order.id(),
                    "payment " + payment.id() + ", " + payment.refundedAmount() + " cents of " + order.total()));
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
        refunds.dueOverpayments(orderId).forEach(this::giveBackOverpayment);
        Order order = orders.find(orderId).orElse(null);
        if (order == null || order.status() != Order.Status.REFUND_PENDING || !giveBack(order)) {
            return;
        }
        transaction.executeWithoutResult(status -> orders.findForUpdate(orderId)
                .filter(current -> current.status() == Order.Status.REFUND_PENDING)
                .ifPresent(this::refunded));
    }

    /** Refunds one payment that does not pay its order. A failure is tried again later. */
    public void giveBackOverpayment(RefundTasks.Overpayment overpayment) {
        if (!refunds.claimOverpayment(overpayment.paymentId())) {
            return;
        }
        Order order = orders.find(overpayment.orderId()).orElse(null);
        PaymentGateway payments = gateway.getIfAvailable();
        if (order == null || payments == null || !payments.provider().equals(order.payment().provider())) {
            log.warn("Cannot refund payment {}: its provider is not configured", overpayment.paymentId());
            refunds.postponeOverpayment(overpayment.paymentId());
            return;
        }
        try {
            payments.refund(order.organizationId(), overpayment.paymentId(), overpayment.amount());
            refunds.doneOverpayment(overpayment.paymentId());
        } catch (PaymentUnavailableException exception) {
            log.warn("Could not refund payment {}: {}", overpayment.paymentId(), exception.getMessage());
            refunds.postponeOverpayment(overpayment.paymentId());
        }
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

    /** A payment only counts for the orders of the account it was read from. */
    private static boolean isOfAnotherSeller(Order order, PaymentGateway.Payment payment) {
        boolean other = order.organizationId() != null
                && payment.sellerId() != null
                && !order.organizationId().equals(payment.sellerId());
        if (other) {
            log.warn("Ignored a payment of another seller for order {}", order.id());
        }
        return other;
    }

    /** The one payment of the order, for the amount of the order. */
    private static boolean isTheOrdersPayment(Order order, PaymentGateway.Payment payment) {
        String known = order.payment().id();
        return payment.amount() == order.total() && (known == null || known.equals(payment.id()));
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
