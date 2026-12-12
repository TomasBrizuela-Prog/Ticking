package com.ticking.notifications.domain;

import com.ticking.auth.api.AccountEvents;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/** Queues the e-mails an account asks for. How often they can be asked is up to who asks. */
@Component
@RequiredArgsConstructor
class AccountEmails {

    private final OutboxStore outbox;

    @EventListener
    void on(AccountEvents.VerificationRequested event) {
        add(Email.Kind.VERIFY_EMAIL, event.userId(), event.email());
    }

    @EventListener
    void on(AccountEvents.PasswordResetRequested event) {
        add(Email.Kind.RESET_PASSWORD, event.userId(), event.email());
    }

    private void add(Email.Kind kind, UUID userId, String email) {
        Email message = Email.aboutAccount(kind, userId, email);
        outbox.add(kind.name() + ":" + message.id(), message);
    }
}
