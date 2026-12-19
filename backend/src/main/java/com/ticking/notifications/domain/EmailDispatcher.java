package com.ticking.notifications.domain;

import com.ticking.auth.api.AccountLinks;
import com.ticking.ticketing.api.TicketDirectory;
import com.ticking.ticketing.api.TicketDirectory.IssuedTicket;
import java.util.List;
import java.util.Optional;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/** Sends the pending e-mails, one transaction each, so a failure only delays its own. */
@Slf4j
@Service
public class EmailDispatcher {

    private static final int BATCH = 20;

    private final OutboxStore outbox;
    private final Mailer mailer;
    private final TicketDirectory tickets;
    private final AccountLinks links;
    private final TransactionTemplate transaction;
    private final String frontendUrl;

    EmailDispatcher(
            OutboxStore outbox,
            Mailer mailer,
            TicketDirectory tickets,
            AccountLinks links,
            TransactionTemplate transaction,
            @Value("${ticking.auth.frontend-url}") String frontendUrl) {
        this.outbox = outbox;
        this.mailer = mailer;
        this.tickets = tickets;
        this.links = links;
        this.transaction = transaction;
        this.frontendUrl = frontendUrl;
    }

    @Scheduled(fixedDelayString = "${ticking.mail.dispatch-interval}")
    public void dispatch() {
        if (!mailer.isAvailable()) {
            return;
        }
        for (int sent = 0; sent < BATCH; sent++) {
            if (!Boolean.TRUE.equals(transaction.execute(status -> dispatchNext()))) {
                return;
            }
        }
    }

    /** Returns false when nothing is due. */
    private boolean dispatchNext() {
        Optional<Email> next = outbox.lockNextDue();
        next.ifPresent(this::deliver);
        return next.isPresent();
    }

    private void deliver(Email email) {
        if (email.isAboutAccount()) {
            deliverLink(email);
            return;
        }
        List<IssuedTicket> attached =
                email.kind() == Email.Kind.TICKETS ? tickets.validTicketsOf(email.orderId(), email.recipient()) : List.of();
        // The order was refunded before its tickets went out: there is nothing left to send.
        if (email.kind() == Email.Kind.TICKETS && attached.isEmpty()) {
            outbox.markSent(email.id());
            return;
        }
        attempt(email, () -> mailer.send(email, attached));
    }

    /** The link is made now; an account with nothing left to do gets no e-mail. */
    private void deliverLink(Email email) {
        Optional<String> link = switch (email.kind()) {
            case VERIFY_EMAIL -> links.verification(email.accountId());
            case SELLER_BROKEN -> Optional.of(frontendUrl + "/producer/payments");
            default -> links.passwordReset(email.accountId());
        };
        link.ifPresentOrElse(
                url -> attempt(email, () -> mailer.sendLink(email, url)), () -> outbox.markSent(email.id()));
    }

    private void attempt(Email email, Runnable send) {
        try {
            send.run();
            outbox.markSent(email.id());
        } catch (RuntimeException failure) {
            // The address is personal data, so only the id of the e-mail is logged.
            log.warn("Could not send e-mail {}: {}", email.id(), failure.getClass().getSimpleName());
            outbox.markAttemptFailed(email.id());
        }
    }
}
