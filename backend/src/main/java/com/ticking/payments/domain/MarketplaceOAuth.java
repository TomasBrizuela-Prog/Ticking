package com.ticking.payments.domain;

import java.time.Duration;

/** The provider's authorization of a marketplace to act for a seller. */
public interface MarketplaceOAuth {

    /** Where the seller is sent to authorize the marketplace. */
    String authorizationUrl(String state, String codeChallenge);

    /**
     * @throws RejectedException if the provider does not accept the code
     * @throws com.ticking.payments.api.PaymentUnavailableException if it did not answer properly
     */
    Tokens exchange(String code, String codeVerifier);

    /**
     * The refresh token it returns replaces the one used.
     *
     * @throws RejectedException if the authorization is no longer valid
     * @throws com.ticking.payments.api.PaymentUnavailableException if it did not answer properly
     */
    Tokens refresh(String refreshToken);

    record Tokens(String accessToken, String refreshToken, String userId, String publicKey, Duration expiresIn) {}

    /** The provider answered and said no: repeating it would not help. */
    class RejectedException extends RuntimeException {

        public RejectedException(String message) {
            super(message);
        }
    }
}
