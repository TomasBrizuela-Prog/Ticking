package com.ticking.auth.api;

import com.ticking.auth.domain.EmailVerification;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** What other modules need to know about an account's e-mail. */
@Component
@RequiredArgsConstructor
public class VerifiedAccounts {

    private final EmailVerification verification;

    public boolean isVerified(UUID userId) {
        return verification.isVerified(userId);
    }
}
