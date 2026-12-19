package com.ticking.ticketing.api;

import java.time.Instant;
import java.util.UUID;

/** What happens to tickets. Published inside the transaction that does it. */
public final class TicketEvents {

    private TicketEvents() {}

    public record Notice(
            UUID transferId,
            UUID orderId,
            String senderEmail,
            String recipientEmail,
            String eventName,
            String venueLabel,
            Instant startsAt) {}

    /** Somebody who was passed a ticket: the order, and its e-mails, belong to another account. */
    public record Holder(
            UUID orderId, UUID performanceId, String email, String eventName, String venueLabel, Instant startsAt) {}

    public record HolderCancelled(Holder holder) {}

    /** The holder's start is already the new one. */
    public record HolderRescheduled(Holder holder, Instant previousStartsAt) {}

    public record Transferred(Notice notice) {}

    /** The recipient has no verified account yet: the ticket waits for it. */
    public record Invited(Notice notice) {}
}
