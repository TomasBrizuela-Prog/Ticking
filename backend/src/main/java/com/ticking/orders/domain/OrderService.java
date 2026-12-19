package com.ticking.orders.domain;

import com.ticking.catalog.api.EventDirectory;
import com.ticking.catalog.api.EventDirectory.EventOnSale;
import com.ticking.orders.api.OrderEvents;
import com.ticking.payments.api.SellerDirectory;
import com.ticking.shared.api.AuditLog;
import com.ticking.queue.api.QueueGate;
import com.ticking.reservations.api.SeatHolds;
import com.ticking.reservations.api.SeatHolds.HeldPurchase;
import com.ticking.shared.api.ApiException;
import com.ticking.ticketing.api.TicketIssuer;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** What buyers and the back office ask of orders. Payments are in {@link PaymentCheckout}. */
@Service
@RequiredArgsConstructor
public class OrderService {

    private final OrderStore orders;
    private final SeatHolds holds;
    private final QueueGate queue;
    private final EventDirectory events;
    private final TicketIssuer tickets;
    private final ApplicationEventPublisher published;
    private final SellerDirectory sellers;
    private final RefundTasks refunds;
    private final AuditLog audit;

    /**
     * Idempotent per hold: asking again returns the same order, unless its payment was rejected,
     * in which case a new one is created to try again.
     */
    @Transactional
    public Order create(UUID userId, UUID holdId, String admission) {
        Order existing = orders.findByHold(holdId).orElse(null);
        if (existing != null) {
            return ownedBy(existing, userId);
        }
        HeldPurchase hold = holds.findActive(holdId, userId).orElseThrow(OrderService::expired);
        queue.requireAdmission(userId, hold.performanceId(), admission);
        EventOnSale event = events.findOnSale(hold.eventId()).orElseThrow(OrderService::expired);
        EventDirectory.Performance performance =
                event.performance(hold.performanceId()).orElseThrow(OrderService::expired);
        if (!sellers.canSell(event.organizationId())) {
            throw new ApiException(HttpStatus.CONFLICT, "Ticket sales of this event are paused.");
        }
        List<Order.Line> lines = hold.seats().stream()
                .map(seat -> new Order.Line(
                        seat.seatId(), seat.sectorName(), seat.row(), seat.number(), seat.gate(), seat.price()))
                .toList();
        orders.insert(new Order(
                UUID.randomUUID(),
                userId,
                event.id(),
                performance.id(),
                holdId,
                Order.Status.PENDING,
                hold.total(),
                serviceFeeIncludedIn(hold.total()),
                null,
                event.name(),
                event.venueLabel(),
                performance.startsAt(),
                hold.expiresAt(),
                lines,
                Order.Payment.NONE,
                event.organizationId(),
                null));
        return orders.findByHold(holdId).orElseThrow();
    }

    @Transactional(readOnly = true)
    public Order get(UUID userId, UUID orderId) {
        return ownedBy(orders.find(orderId).orElseThrow(OrderService::notFound), userId);
    }

    @Transactional(readOnly = true)
    public Order.Status statusOf(UUID orderId) {
        return orders.find(orderId).orElseThrow(OrderService::notFound).status();
    }

    @Transactional(readOnly = true)
    public List<Order> paidBy(UUID userId) {
        return orders.findPaidByUser(userId);
    }

    /**
     * Voids the tickets, puts the seats back on sale and leaves the order owing the money, which
     * is given back once this is committed. Refunding again changes nothing.
     */
    @Transactional
    public void refund(UUID orderId, UUID actorId) {
        Order order = orders.findForUpdate(orderId).orElseThrow(OrderService::notFound);
        if (order.status() == Order.Status.REFUNDED || order.status() == Order.Status.REFUND_PENDING) {
            return;
        }
        if (order.status() != Order.Status.PAID) {
            throw new ApiException(HttpStatus.CONFLICT, "Only paid orders can be refunded.");
        }
        tickets.voidTickets(orderId);
        holds.cancelSale(order.holdId());
        orders.markRefundPending(orderId, order.payment().id(), Order.RefundReason.ADMIN);
        audit.record(new AuditLog.Entry(
                actorId, AuditLog.Action.ORDER_REFUNDED, "order", orderId, Order.RefundReason.ADMIN.name()));
    }

    /**
     * The buyer does not want the new date of a rescheduled performance. The refund joins the
     * same queue as the rest; asking again changes nothing.
     */
    @Transactional
    public void requestRefund(UUID userId, UUID orderId) {
        Order order = ownedBy(orders.findForUpdate(orderId).orElseThrow(OrderService::notFound), userId);
        if (order.status() == Order.Status.REFUNDED || order.status() == Order.Status.REFUND_PENDING) {
            return;
        }
        if (order.status() != Order.Status.PAID
                || order.refundUntil() == null
                || !order.refundUntil().isAfter(Instant.now())) {
            throw new ApiException(HttpStatus.CONFLICT, "This order can no longer be refunded on request.");
        }
        if (!tickets.allStillWith(orderId, userId)) {
            throw new ApiException(
                    HttpStatus.CONFLICT, "A ticket of this order was used or transferred to someone else.");
        }
        refunds.add(orderId, Order.RefundReason.RESCHEDULE, userId);
        audit.record(new AuditLog.Entry(userId, AuditLog.Action.REFUND_REQUESTED, "order", orderId, null));
    }

    /** Sends the buyer their tickets again. */
    @Transactional
    public void resend(UUID userId, UUID orderId, String requestKey) {
        requestResend(ownedBy(orders.find(orderId).orElseThrow(OrderService::notFound), userId), requestKey);
    }

    /** The same, asked by who runs the event. Orders of other events do not exist for them. */
    @Transactional
    public void resendForEvents(Set<UUID> eventIds, UUID orderId, String requestKey) {
        Order order = orders.find(orderId)
                .filter(found -> eventIds.contains(found.eventId()))
                .orElseThrow(OrderService::notFound);
        requestResend(order, requestKey);
    }

    private void requestResend(Order order, String requestKey) {
        if (order.status() != Order.Status.PAID) {
            throw new ApiException(HttpStatus.CONFLICT, "Only paid orders have tickets to send.");
        }
        published.publishEvent(new OrderEvents.ResendRequested(receipt(order), requestKey));
    }

    static OrderEvents.Receipt receipt(Order order) {
        return new OrderEvents.Receipt(
                order.id(),
                order.buyerEmail(),
                order.eventName(),
                order.venueLabel(),
                order.startsAt(),
                order.total());
    }

    /** Prices include a 10% service fee over the base price. */
    static long serviceFeeIncludedIn(long total) {
        return Math.round(total / 11.0 / 100) * 100;
    }

    /** Someone else's order is answered like one that does not exist. */
    static Order ownedBy(Order order, UUID userId) {
        if (!order.userId().equals(userId)) {
            throw notFound();
        }
        return order;
    }

    static ApiException notFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "There is no order with that id.");
    }

    static ApiException expired() {
        return new ApiException(HttpStatus.GONE, "That hold has expired.");
    }
}
