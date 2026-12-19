package com.ticking.notifications.domain;

import com.ticking.ticketing.api.TicketEvents;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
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

    @EventListener
    void on(TicketEvents.HolderCancelled event) {
        TicketEvents.Holder holder = event.holder();
        outbox.add("holder-cancel:" + key(holder), about(Email.Kind.HOLDER_CANCEL, holder));
    }

    /** One per new date, so a second change is told too. */
    @EventListener
    void on(TicketEvents.HolderRescheduled event) {
        TicketEvents.Holder holder = event.holder();
        outbox.add(
                "holder-reschedule:" + key(holder) + ":" + holder.startsAt().getEpochSecond(),
                about(Email.Kind.HOLDER_RESCHEDULE, holder).rescheduled(event.previousStartsAt(), null));
    }

    private static String key(TicketEvents.Holder holder) {
        return holder.orderId() + ":" + UUID.nameUUIDFromBytes(holder.email().getBytes(StandardCharsets.UTF_8));
    }

    private static Email about(Email.Kind kind, TicketEvents.Holder holder) {
        return Email.aboutOrder(
                kind,
                holder.orderId(),
                holder.email(),
                holder.eventName(),
                holder.venueLabel(),
                holder.startsAt(),
                0);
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
