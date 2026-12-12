package com.ticking.notifications.infrastructure;

import com.ticking.notifications.domain.Email;
import com.ticking.notifications.domain.Mailer;
import com.ticking.ticketing.api.TicketDirectory.IssuedTicket;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import java.util.List;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Component;

/** Sends through the server in {@code spring.mail.*}, if there is one. */
@Component
class SmtpMailer implements Mailer {

    private final ObjectProvider<JavaMailSender> sender;
    private final String from;
    private final String ticketsUrl;

    SmtpMailer(
            ObjectProvider<JavaMailSender> sender,
            @Value("${ticking.mail.from}") String from,
            @Value("${ticking.auth.frontend-url}") String frontendUrl) {
        this.sender = sender;
        this.from = from;
        this.ticketsUrl = frontendUrl + "/my-tickets";
    }

    @Override
    public boolean isAvailable() {
        return sender.getIfAvailable() != null;
    }

    @Override
    public void send(Email email, List<IssuedTicket> tickets) {
        JavaMailSender mail = sender.getObject();
        MimeMessage message = mail.createMimeMessage();
        try {
            MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");
            helper.setFrom(from);
            helper.setTo(email.recipient());
            helper.setSubject(EmailText.subject(email));
            helper.setText(
                    EmailText.plain(email, tickets, ticketsUrl), EmailText.html(email, tickets, ticketsUrl));
            // Images go after the text that refers to them.
            for (int index = 0; index < tickets.size(); index++) {
                helper.addInline(
                        "ticket" + index, new ByteArrayResource(QrImage.png(tickets.get(index).code())), "image/png");
            }
        } catch (MessagingException exception) {
            throw new IllegalStateException("Cannot write the e-mail", exception);
        }
        mail.send(message);
    }

    @Override
    public void sendLink(Email email, String link) {
        JavaMailSender mail = sender.getObject();
        MimeMessage message = mail.createMimeMessage();
        try {
            MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");
            helper.setFrom(from);
            helper.setTo(email.recipient());
            helper.setSubject(EmailText.subject(email));
            helper.setText(EmailText.plainLink(email, link), EmailText.htmlLink(email, link));
        } catch (MessagingException exception) {
            throw new IllegalStateException("Cannot write the e-mail", exception);
        }
        mail.send(message);
    }
}
