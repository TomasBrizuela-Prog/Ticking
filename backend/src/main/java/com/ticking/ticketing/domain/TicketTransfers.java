package com.ticking.ticketing.domain;

import com.ticking.auth.api.AccountDirectory;
import com.ticking.shared.api.ApiException;
import com.ticking.shared.api.AuditLog;
import com.ticking.ticketing.api.TicketEvents;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Passing a ticket to another account. The old ticket is voided, so its QR stops working, and a
 * new one is issued for the same seat.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class TicketTransfers {

    private final TicketStore tickets;
    private final TransferStore transfers;
    private final AccountDirectory accounts;
    private final ApplicationEventPublisher published;
    private final AuditLog audit;
    private final TransactionTemplate transaction;

    /** Repeating a transfer to the same address changes nothing. */
    public Outcome transfer(UUID userId, UUID ticketId, String email) {
        String recipient = email.strip().toLowerCase(Locale.ROOT);
        return transaction.execute(status -> start(userId, ticketId, recipient));
    }

    /** Takes back a transfer nobody received yet. */
    public void cancel(UUID userId, UUID ticketId) {
        transaction.executeWithoutResult(status -> {
            owned(userId, ticketId);
            transfers.pendingOf(ticketId).ifPresent(pending -> transfers.cancel(pending.id()));
        });
    }

    /** Hands over what was waiting for the account of an address, if it is verified by now. */
    public void claim(String email) {
        accounts.verifiedIdOf(email).ifPresent(recipientId -> transfers
                .pendingFor(email)
                .forEach(pending -> transaction.executeWithoutResult(status -> receive(pending, recipientId))));
    }

    public void claimFor(UUID userId) {
        accounts.emailOf(userId).ifPresent(this::claim);
    }

    @Scheduled(
            fixedDelayString = "${ticking.ticketing.transfer-claim-interval}",
            initialDelayString = "${ticking.ticketing.transfer-claim-interval}")
    public void claimPending() {
        for (String email : transfers.pendingEmails()) {
            try {
                claim(email);
            } catch (RuntimeException failure) {
                log.warn("Could not hand over a pending transfer: {}", failure.getMessage());
            }
        }
    }

    private Outcome start(UUID userId, UUID ticketId, String recipient) {
        Ticket ticket = owned(userId, ticketId);
        if (ticket.voided()) {
            boolean repeated = transfers.completedOf(ticketId)
                    .filter(done -> done.toEmail().equals(recipient))
                    .isPresent();
            if (repeated) {
                return Outcome.COMPLETED;
            }
            throw conflict("This ticket is no longer valid.");
        }
        requireTransferable(ticket);
        if (accounts.emailOf(userId).map(recipient::equals).orElse(false)) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "That is your own account.");
        }
        TransferStore.Transfer pending = transfers.pendingOf(ticketId).orElse(null);
        if (pending != null) {
            if (pending.toEmail().equals(recipient)) {
                return Outcome.PENDING;
            }
            throw conflict("This ticket is waiting for someone else. Cancel that transfer first.");
        }
        transfers.add(UUID.randomUUID(), ticket, recipient);
        TransferStore.Transfer added = transfers.pendingOf(ticketId).orElseThrow();
        UUID recipientId = accounts.verifiedIdOf(recipient).orElse(null);
        if (recipientId != null) {
            complete(added, ticket, recipientId);
            return Outcome.COMPLETED;
        }
        published.publishEvent(new TicketEvents.Invited(notice(added, ticket)));
        return Outcome.PENDING;
    }

    private void receive(TransferStore.Transfer pending, UUID recipientId) {
        Ticket ticket = tickets.findForUpdate(pending.ticketId()).orElseThrow();
        boolean stillWaiting = transfers.pendingOf(ticket.id()).isPresent();
        if (!stillWaiting) {
            return;
        }
        if (ticket.voided() || ticket.cancelled() || ticket.usedAt() != null || started(ticket)) {
            transfers.cancel(pending.id());
            return;
        }
        complete(pending, ticket, recipientId);
    }

    private void complete(TransferStore.Transfer transfer, Ticket ticket, UUID recipientId) {
        Ticket issued = ticket.handedTo(UUID.randomUUID(), recipientId, transfer.toEmail());
        // The old one goes first: a seat has a single valid ticket.
        tickets.voidOne(ticket.id());
        tickets.insert(issued);
        transfers.complete(transfer.id(), recipientId, issued.id());
        audit.record(new AuditLog.Entry(
                transfer.fromUserId(),
                AuditLog.Action.TICKET_TRANSFERRED,
                "ticket",
                ticket.id(),
                "New ticket " + issued.id() + " for account " + recipientId));
        published.publishEvent(new TicketEvents.Transferred(notice(transfer, ticket)));
    }

    /** Someone else's ticket is answered like one that does not exist. */
    private Ticket owned(UUID userId, UUID ticketId) {
        return tickets.findForUpdate(ticketId)
                .filter(ticket -> ticket.userId().equals(userId))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "There is no ticket with that id."));
    }

    private static void requireTransferable(Ticket ticket) {
        if (ticket.cancelled()) {
            throw conflict("That performance was cancelled.");
        }
        if (ticket.usedAt() != null) {
            throw conflict("This ticket was already used.");
        }
        if (started(ticket)) {
            throw conflict("The event already started.");
        }
    }

    private static boolean started(Ticket ticket) {
        return !ticket.startsAt().isAfter(Instant.now());
    }

    private TicketEvents.Notice notice(TransferStore.Transfer transfer, Ticket ticket) {
        return new TicketEvents.Notice(
                transfer.id(),
                ticket.orderId(),
                accounts.emailOf(transfer.fromUserId()).orElse(ticket.buyerEmail()),
                transfer.toEmail(),
                ticket.eventName(),
                ticket.venueLabel(),
                ticket.startsAt());
    }

    private static ApiException conflict(String message) {
        return new ApiException(HttpStatus.CONFLICT, message);
    }

    public enum Outcome {
        COMPLETED,
        PENDING
    }
}
