package com.ticking.auth.api;

import com.ticking.auth.domain.EmailVerification;
import com.ticking.auth.domain.PasswordResets;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * The links e-mailed to an account. Ask for one right before sending it: it carries a secret.
 * The token travels in the fragment, which browsers never send to servers.
 */
@Component
public class AccountLinks {

    private final EmailVerification verification;
    private final PasswordResets resets;
    private final String frontendUrl;

    AccountLinks(
            EmailVerification verification,
            PasswordResets resets,
            @Value("${ticking.auth.frontend-url}") String frontendUrl) {
        this.verification = verification;
        this.resets = resets;
        this.frontendUrl = frontendUrl;
    }

    /** Empty when there is nothing left to verify. */
    public Optional<String> verification(UUID userId) {
        return verification.newToken(userId).map(token -> frontendUrl + "/verify-email#token=" + token);
    }

    /** Empty when the account is gone. Any earlier reset link stops working. */
    public Optional<String> passwordReset(UUID userId) {
        return resets.newToken(userId).map(token -> frontendUrl + "/reset-password#token=" + token);
    }
}
