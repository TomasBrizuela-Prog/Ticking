package com.ticking.notifications;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.ticking.PurchaseFlowTest;
import com.ticking.auth.domain.Role;
import com.ticking.notifications.domain.EmailDispatcher;
import jakarta.mail.Message;
import jakarta.mail.MessagingException;
import jakarta.mail.Part;
import jakarta.mail.internet.MimeMessage;
import jakarta.mail.internet.MimeMultipart;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/** The e-mails of a purchase. The mail server is replaced by one that remembers what it got. */
class EmailTests extends PurchaseFlowTest {

    @MockitoBean
    private JavaMailSender mailServer;

    @Autowired
    private EmailDispatcher dispatcher;

    private final List<MimeMessage> delivered = new ArrayList<>();
    private boolean serverDown;

    @BeforeEach
    void fakeTheMailServer() {
        when(mailServer.createMimeMessage()).thenAnswer(call -> new MimeMessage((jakarta.mail.Session) null));
        doAnswer(call -> {
                    if (serverDown) {
                        throw new MailSendException("The server is down");
                    }
                    delivered.add(call.getArgument(0));
                    return null;
                })
                .when(mailServer)
                .send(any(MimeMessage.class));
        // E-mails other tests left pending are not part of this one.
        jdbc.sql("delete from email_outbox").update();
    }

    @Test
    void aPurchaseSendsOneEmailWithAQrPerTicket() throws Exception {
        com.ticking.auth.domain.User account = createUser();
        Session buyer = signIn(account);
        JsonNode order = order(buyer, hold(buyer, seat(1), seat(2)));
        pay(buyer, order, false);
        pay(buyer, order, false);

        dispatcher.dispatch();
        dispatcher.dispatch();

        assertThat(delivered).hasSize(1);
        MimeMessage email = delivered.getFirst();
        email.saveChanges();
        assertThat(email.getRecipients(Message.RecipientType.TO)[0]).hasToString(account.getEmail());
        assertThat(email.getSubject()).isEqualTo("Tus entradas para Sold show");
        assertThat(images(email)).isEqualTo(2);
    }

    @Test
    void aRejectedPaymentSendsNothing() throws Exception {
        Session buyer = buyer();
        pay(buyer, order(buyer, hold(buyer, seat(1))), true);

        dispatcher.dispatch();

        assertThat(delivered).isEmpty();
    }

    @Test
    void aMailServerThatIsDownDoesNotStopTheSale() throws Exception {
        serverDown = true;
        Session buyer = buyer();

        assertThat(pay(buyer, order(buyer, hold(buyer, seat(1))), false).get("status").asText())
                .isEqualTo("paid");
        dispatcher.dispatch();

        assertThat(delivered).isEmpty();
        // It is tried again later.
        serverDown = false;
        jdbc.sql("update email_outbox set next_attempt_at = now()").update();
        dispatcher.dispatch();
        assertThat(delivered).hasSize(1);
    }

    @Test
    void theBuyerCanAskForTheTicketsAgainButNotNonStop() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        pay(buyer, order, false);

        resend(buyer, "/api/orders/{id}/resend", order, "first", 202);
        // The same request repeated does not count twice.
        resend(buyer, "/api/orders/{id}/resend", order, "first", 202);
        resend(buyer, "/api/orders/{id}/resend", order, "second", 429);
        dispatcher.dispatch();

        assertThat(delivered).hasSize(2);
    }

    @Test
    void nobodyElseCanAskForThem() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        pay(buyer, order, false);

        resend(buyer(), "/api/orders/{id}/resend", order, "key", 404);
        resend(buyer(), "/api/producer/orders/{id}/resend", order, "key", 403);
        resend(signIn(createUser(Role.PRODUCER)), "/api/producer/orders/{id}/resend", order, "key", 404);
        resend(signIn(admin), "/api/producer/orders/{id}/resend", order, "key", 202);
    }

    @Test
    void aRefundIsAnnounced() throws Exception {
        Session buyer = buyer();
        JsonNode order = order(buyer, hold(buyer, seat(1)));
        pay(buyer, order, false);
        dispatcher.dispatch();

        refund(signIn(admin), order, 200);
        dispatcher.dispatch();

        assertThat(delivered).hasSize(2);
        assertThat(delivered.get(1).getSubject()).isEqualTo("Reembolsamos tu compra de Sold show");
    }

    private void resend(Session session, String path, JsonNode order, String key, int expected) throws Exception {
        mockMvc.perform(authorized(
                        json(
                                post(path, UUID.fromString(order.get("id").asText())),
                                Map.of("idempotencyKey", key)),
                        session))
                .andExpect(status().is(expected));
    }

    private static int images(Part part) throws MessagingException, IOException {
        if (part.isMimeType("image/png")) {
            return 1;
        }
        int found = 0;
        if (part.getContent() instanceof MimeMultipart multipart) {
            for (int index = 0; index < multipart.getCount(); index++) {
                found += images(multipart.getBodyPart(index));
            }
        }
        return found;
    }
}
