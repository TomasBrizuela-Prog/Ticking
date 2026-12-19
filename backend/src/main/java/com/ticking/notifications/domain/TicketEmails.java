package com.ticking.notifications.domain;

import com.ticking.ticketing.api.TicketEvents;
import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/** Tells both ends of a ticket transfer. */
@Component
@RequiredArgsConstructor
class TicketEmails {

    private final OutboxStore outbox;

    @EventListener
    void on(TicketEvents.Transferred event) {
        add("transfer-sent:", Email.Kind.TRANSFER_SENT, event.notice().senderEmail(), event.notice());
        add("transfer-received:", Email.Kind.TRANSFER_RECEIVED, event.notice().recipientEmail(), event.notice());
    }

    @EventListener
    void on(TicketEvents.Invited event) {
        add("transfer-invite:", Email.Kind.TRANSFER_INVITE, event.notice().recipientEmail(), event.notice());
    }

    private void add(String prefix, Email.Kind kind, String recipient, TicketEvents.Notice notice) {
        outbox.add(prefix + notice.transferId(), Email.aboutOrder(
                kind,
                notice.orderId(),
                recipient,
                notice.eventName(),
                notice.venueLabel(),
                notice.startsAt(),
                0));
    }
}
