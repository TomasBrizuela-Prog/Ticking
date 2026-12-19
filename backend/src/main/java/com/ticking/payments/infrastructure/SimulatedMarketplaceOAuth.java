package com.ticking.payments.infrastructure;

import com.ticking.payments.domain.MarketplaceOAuth;
import java.time.Duration;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * Stands in for the authorization while payments are simulated: it sends the browser straight
 * back to the callback. It only exists in the local and test profiles.
 */
@Component
@Profile({"local", "test"})
@ConditionalOnProperty(name = "ticking.payments.gateway", havingValue = "simulated")
class SimulatedMarketplaceOAuth implements MarketplaceOAuth {

    private static final Duration LIFE = Duration.ofDays(180);

    private final String redirectUri;

    SimulatedMarketplaceOAuth(@Value("${ticking.payments.mercadopago.redirect-uri}") String redirectUri) {
        this.redirectUri = redirectUri;
    }

    @Override
    public String authorizationUrl(String state, String codeChallenge) {
        return UriComponentsBuilder.fromUriString(redirectUri)
                .queryParam("code", "simulated-" + UUID.randomUUID())
                .queryParam("state", state)
                .toUriString();
    }

    @Override
    public Tokens exchange(String code, String codeVerifier) {
        return tokens(code);
    }

    @Override
    public Tokens refresh(String refreshToken) {
        return tokens(refreshToken);
    }

    private static Tokens tokens(String seed) {
        String id = String.valueOf(Math.floorMod(seed.hashCode(), 1_000_000_000));
        return new Tokens("simulated-access-" + id, "simulated-refresh-" + id, id, "simulated-public-" + id, LIFE);
    }
}
