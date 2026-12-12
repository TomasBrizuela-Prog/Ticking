package com.ticking.notifications.domain;

import com.ticking.orders.api.OrderEvents;
import com.ticking.shared.api.ApiException;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/** Writes the e-mail that each thing happening to an order calls for. */
@Component
@RequiredArgsConstructor
class OrderEmails {

    private final OutboxStore outbox;

    @EventListener
    void on(OrderEvents.Paid event) {
        add("paid:" + event.receipt().orderId(), Email.Kind.TICKETS, event.receipt());
    }

    @EventListener
    void on(OrderEvents.Refunded event) {
        add("refund:" + event.receipt().orderId(), Email.Kind.REFUND, event.receipt());
    }

    @EventListener
    void on(OrderEvents.LateRefunded event) {
        add("refund:" + event.receipt().orderId(), Email.Kind.LATE_REFUND, event.receipt());
    }

    /** One resend per order per minute, so the button cannot be used to flood a mailbox. */
    @EventListener
    void on(OrderEvents.ResendRequested event) {
        UUID orderId = event.receipt().orderId();
        String key = "resend:" + orderId + ":" + event.requestKey();
        if (outbox.resentRecently(orderId, key)) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "Wait a minute before sending them again.");
        }
        add(key, Email.Kind.TICKETS, event.receipt());
    }

    private void add(String key, Email.Kind kind, OrderEvents.Receipt receipt) {
        outbox.add(key, new Email(
                UUID.randomUUID(),
                kind,
                receipt.orderId(),
                receipt.buyerEmail(),
                receipt.eventName(),
                receipt.venueLabel(),
                receipt.startsAt(),
                receipt.total(),
                null));
    }
}
