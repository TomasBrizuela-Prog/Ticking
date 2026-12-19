package com.ticking.notifications.domain;

import com.ticking.auth.api.OrganizationDirectory;
import com.ticking.payments.api.SellerEvents;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/** Warns the members of an organization that it cannot sell any more. */
@Component
@RequiredArgsConstructor
class SellerEmails {

    private final OutboxStore outbox;
    private final OrganizationDirectory organizations;

    @EventListener
    void on(SellerEvents.ConnectionBroken event) {
        organizations.membersOf(event.organizationId()).forEach(member -> {
            Email message = Email.aboutAccount(Email.Kind.SELLER_BROKEN, member.userId(), member.email());
            outbox.add("seller-broken:" + UUID.randomUUID(), message);
        });
    }
}
