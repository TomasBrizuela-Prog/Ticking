package com.ticking.notifications.domain;

import com.ticking.ticketing.api.TicketDirectory.IssuedTicket;
import java.util.List;

/** Delivers e-mails. */
public interface Mailer {

    /** False when no mail server is configured: e-mails then wait in the outbox. */
    boolean isAvailable();

    /** The tickets are empty for e-mails that carry none. Throws if the e-mail was not accepted. */
    void send(Email email, List<IssuedTicket> tickets);

    /** An account e-mail around its link. Throws if the e-mail was not accepted. */
    void sendLink(Email email, String link);
}
