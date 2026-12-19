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

    public record Transferred(Notice notice) {}

    /** The recipient has no verified account yet: the ticket waits for it. */
    public record Invited(Notice notice) {}
}
