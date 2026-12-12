package com.ticking.orders.domain;

import com.ticking.catalog.api.EventDirectory;
import com.ticking.catalog.api.EventDirectory.EventOnSale;
import com.ticking.orders.api.OrderEvents;
import com.ticking.payments.api.PaymentGateway;
import com.ticking.reservations.api.SeatHolds;
import com.ticking.reservations.api.SeatHolds.HeldPurchase;
import com.ticking.shared.api.ApiException;
import com.ticking.ticketing.api.TicketIssuer;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class OrderService {

    private final OrderStore orders;
    private final SeatHolds holds;
    private final EventDirectory events;
    private final TicketIssuer tickets;
    private final ObjectProvider<PaymentGateway> gateway;
    private final ApplicationEventPublisher published;

    /** Idempotent per hold: asking again returns the same order. */
    @Transactional
    public Order create(UUID userId, UUID holdId) {
        Order existing = orders.findByHold(holdId).orElse(null);
        if (existing != null) {
            return ownedBy(existing, userId);
        }
        HeldPurchase hold = holds.findActive(holdId, userId).orElseThrow(OrderService::expired);
        EventOnSale event = events.findOnSale(hold.eventId()).orElseThrow(OrderService::expired);
        EventDirectory.Performance performance =
                event.performance(hold.performanceId()).orElseThrow(OrderService::expired);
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
                lines));
        return orders.findByHold(holdId).orElseThrow();
    }

    @Transactional(readOnly = true)
    public Order get(UUID userId, UUID orderId) {
        return ownedBy(orders.find(orderId).orElseThrow(OrderService::notFound), userId);
    }

    @Transactional(readOnly = true)
    public List<Order> paidBy(UUID userId) {
        return orders.findPaidByUser(userId);
    }

    /**
     * Charges the order and, if approved, sells the seats and issues the tickets, all or nothing.
     * Paying a paid order returns it unchanged. A rejected order can be retried while its hold lasts.
     */
    @Transactional
    public Order pay(UUID userId, UUID orderId, String buyerEmail, boolean simulateRejection) {
        Order order = ownedBy(orders.findForUpdate(orderId).orElseThrow(OrderService::notFound), userId);
        if (order.status() == Order.Status.PAID) {
            return order;
        }
        holds.lockActive(order.holdId(), userId).orElseThrow(OrderService::expired);
        PaymentGateway payments = paymentGateway();
        if (payments.charge(new PaymentGateway.Charge(orderId, order.total(), buyerEmail, simulateRejection))) {
            holds.sell(order.holdId());
            orders.markPaid(orderId, buyerEmail);
            tickets.issue(paidOrder(order, buyerEmail));
            published.publishEvent(new OrderEvents.Paid(receipt(order, buyerEmail)));
        } else {
            orders.markRejected(orderId);
        }
        return orders.find(orderId).orElseThrow();
    }

    /**
     * Returns the money, puts the seats back on sale and voids the tickets. Refunding a refunded
     * order changes nothing.
     */
    @Transactional
    public Order refund(UUID orderId) {
        Order order = orders.findForUpdate(orderId).orElseThrow(OrderService::notFound);
        if (order.status() == Order.Status.REFUNDED) {
            return order;
        }
        if (order.status() != Order.Status.PAID) {
            throw new ApiException(HttpStatus.CONFLICT, "Only paid orders can be refunded.");
        }
        PaymentGateway payments = paymentGateway();
        tickets.voidTickets(orderId);
        holds.cancelSale(order.holdId());
        orders.markRefunded(orderId);
        payments.refund(orderId, order.total());
        published.publishEvent(new OrderEvents.Refunded(receipt(order, order.buyerEmail())));
        return orders.find(orderId).orElseThrow();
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
        published.publishEvent(new OrderEvents.ResendRequested(receipt(order, order.buyerEmail()), requestKey));
    }

    private static OrderEvents.Receipt receipt(Order order, String buyerEmail) {
        return new OrderEvents.Receipt(
                order.id(), buyerEmail, order.eventName(), order.venueLabel(), order.startsAt(), order.total());
    }

    private PaymentGateway paymentGateway() {
        PaymentGateway payments = gateway.getIfAvailable();
        if (payments == null) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Payments are not available yet.");
        }
        return payments;
    }

    /** Prices include a 10% service fee over the base price. */
    static long serviceFeeIncludedIn(long total) {
        return Math.round(total / 11.0 / 100) * 100;
    }

    private static TicketIssuer.PaidOrder paidOrder(Order order, String buyerEmail) {
        return new TicketIssuer.PaidOrder(
                order.id(),
                order.userId(),
                order.eventId(),
                order.performanceId(),
                buyerEmail,
                order.eventName(),
                order.venueLabel(),
                order.startsAt(),
                order.lines().stream()
                        .map(line -> new TicketIssuer.Seat(line.seatId(), line.sectorName(), line.row(),
                                line.number(), line.gate(), line.price()))
                        .toList());
    }

    /** Someone else's order is answered like one that does not exist. */
    private static Order ownedBy(Order order, UUID userId) {
        if (!order.userId().equals(userId)) {
            throw notFound();
        }
        return order;
    }

    private static ApiException notFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "There is no order with that id.");
    }

    private static ApiException expired() {
        return new ApiException(HttpStatus.GONE, "That hold has expired.");
    }
}
