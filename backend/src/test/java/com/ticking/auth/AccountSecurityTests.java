package com.ticking.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.ticking.ApiTest;
import com.ticking.auth.domain.AccountService;
import com.ticking.auth.domain.User;
import com.ticking.notifications.domain.Email;
import com.ticking.notifications.domain.EmailDispatcher;
import com.ticking.notifications.domain.Mailer;
import com.ticking.shared.api.ApiException;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/** E-mail verification, password reset and linking Google, following the links that are sent. */
class AccountSecurityTests extends ApiTest {

    @MockitoBean
    private Mailer mailer;

    @Autowired
    private EmailDispatcher dispatcher;

    @Autowired
    private AccountService accounts;

    @Autowired
    private JdbcClient jdbc;

    @BeforeEach
    void readMail() {
        jdbc.sql("delete from email_outbox").update();
        Mockito.when(mailer.isAvailable()).thenReturn(true);
    }

    @Test
    void registeringSendsALinkThatVerifiesTheAddress() throws Exception {
        String email = address();
        Session session = register(email);
        assertThat(verified(session)).isFalse();

        String token = tokenSent(Email.Kind.VERIFY_EMAIL);
        confirm(token, 204);
        confirm(token, 204);

        assertThat(verified(session)).isTrue();
    }

    @Test
    void aTamperedVerificationLinkIsRefused() throws Exception {
        register(address());
        String token = tokenSent(Email.Kind.VERIFY_EMAIL);
        String[] parts = token.split("\\.");

        confirm(UUID.randomUUID() + "." + parts[1] + "." + parts[2], 400);
        confirm(parts[0] + "." + (Long.parseLong(parts[1]) + 1) + "." + parts[2], 400);
        confirm("nonsense", 400);
    }

    @Test
    void theVerificationLinkCanOnlyBeSentAgainAfterAWhile() throws Exception {
        Session session = register(address());

        resend(session, 429);
        jdbc.sql("update users set verification_sent_at = now() - interval '2 minutes'").update();

        resend(session, 202);
    }

    @Test
    void askingForAResetAnswersTheSameWhetherTheAccountExistsOrNot() throws Exception {
        User user = createUser();

        requestReset(address());
        requestReset(user.getEmail());
        requestReset(user.getEmail());

        assertThat(jdbc.sql("select count(*) from email_outbox where kind = 'RESET_PASSWORD'")
                        .query(Integer.class)
                        .single())
                .isEqualTo(1);
    }

    @Test
    void aResetLinkWorksOnceAndClosesEverySession() throws Exception {
        User user = createUser();
        Session before = signIn(user);
        requestReset(user.getEmail());
        String token = tokenSent(Email.Kind.RESET_PASSWORD);

        reset(token, "a-brand-new-password", 204);
        reset(token, "another-password", 400);

        mockMvc.perform(post("/api/auth/refresh").cookie(before.refreshCookie())).andExpect(status().isUnauthorized());
        logIn(user.getEmail(), PASSWORD, 401);
        logIn(user.getEmail(), "a-brand-new-password", 200);
    }

    @Test
    void anExpiredResetLinkIsRefused() throws Exception {
        User user = createUser();
        requestReset(user.getEmail());
        String token = tokenSent(Email.Kind.RESET_PASSWORD);
        jdbc.sql("update password_reset_tokens set expires_at = now() - interval '1 second'").update();

        reset(token, "a-brand-new-password", 400);
    }

    @Test
    void onlyAVerifiedAccountIsLinkedToGoogle() throws Exception {
        String email = address();
        register(email);

        assertThatThrownBy(() -> accounts.signInWithGoogle("subject-" + email, email, "Someone"))
                .isInstanceOf(ApiException.class);

        confirm(tokenSent(Email.Kind.VERIFY_EMAIL), 204);
        User linked = accounts.signInWithGoogle("subject-" + email, email, "Someone");

        assertThat(linked.getEmail()).isEqualTo(email);
        assertThat(accounts.signInWithGoogle("subject-" + email, email, "Someone").getId())
                .isEqualTo(linked.getId());
        // The password still works.
        logIn(email, PASSWORD, 200);
        assertThatThrownBy(() -> accounts.signInWithGoogle("another-subject", email, "Someone"))
                .isInstanceOf(ApiException.class);
    }

    private static String address() {
        return "account-" + UUID.randomUUID() + "@example.com";
    }

    private Session register(String email) throws Exception {
        return session(mockMvc.perform(json(post("/api/auth/register"),
                        Map.of("email", email, "password", PASSWORD, "displayName", "New buyer")))
                .andExpect(status().isCreated())
                .andReturn());
    }

    private boolean verified(Session session) throws Exception {
        String body = mockMvc.perform(authorized(get("/api/me"), session))
                .andReturn()
                .getResponse()
                .getContentAsString();
        return objectMapper.readTree(body).get("emailVerified").asBoolean();
    }

    /** Sends the queued e-mails and takes the token out of the last link of that kind. */
    private String tokenSent(Email.Kind kind) {
        dispatcher.dispatch();
        ArgumentCaptor<Email> email = ArgumentCaptor.forClass(Email.class);
        ArgumentCaptor<String> link = ArgumentCaptor.forClass(String.class);
        Mockito.verify(mailer, Mockito.atLeastOnce()).sendLink(email.capture(), link.capture());
        assertThat(email.getValue().kind()).isEqualTo(kind);
        Mockito.verify(mailer, Mockito.never()).send(any(), any());
        assertThat(link.getValue()).contains("#token=");
        return link.getValue().substring(link.getValue().indexOf('=') + 1);
    }

    private void confirm(String token, int expected) throws Exception {
        mockMvc.perform(json(post("/api/auth/verification/confirm"), Map.of("token", token)))
                .andExpect(status().is(expected));
    }

    private void resend(Session session, int expected) throws Exception {
        mockMvc.perform(authorized(post("/api/auth/verification/resend"), session))
                .andExpect(status().is(expected));
    }

    private void requestReset(String email) throws Exception {
        mockMvc.perform(json(post("/api/auth/password-reset"), Map.of("email", email)))
                .andExpect(status().isAccepted());
    }

    private void reset(String token, String password, int expected) throws Exception {
        mockMvc.perform(json(post("/api/auth/password-reset/confirm"),
                        Map.of("token", token, "password", password)))
                .andExpect(status().is(expected));
    }

    private void logIn(String email, String password, int expected) throws Exception {
        mockMvc.perform(json(post("/api/auth/login"), Map.of("email", email, "password", password)))
                .andExpect(status().is(expected));
    }
}
