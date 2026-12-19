package com.ticking.payments.infrastructure;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.ticking.payments.api.PaymentUnavailableException;
import com.ticking.payments.domain.MarketplaceOAuth;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.util.UriComponentsBuilder;

/** Mercado Pago's OAuth: https://www.mercadopago.com.ar/developers/es/docs/security/oauth */
class HttpMarketplaceOAuth implements MarketplaceOAuth {

    private static final String AUTHORIZATION = "https://auth.mercadopago.com.ar/authorization";
    private static final String TOKEN_PATH = "/oauth/token";

    private final RestClient api;
    private final String clientId;
    private final String clientSecret;
    private final String redirectUri;
    private final boolean testToken;

    HttpMarketplaceOAuth(RestClient api, String clientId, String clientSecret, String redirectUri, boolean testToken) {
        this.api = api;
        this.clientId = clientId;
        this.clientSecret = clientSecret;
        this.redirectUri = redirectUri;
        this.testToken = testToken;
    }

    @Override
    public String authorizationUrl(String state, String codeChallenge) {
        return UriComponentsBuilder.fromUriString(AUTHORIZATION)
                .queryParam("client_id", "{clientId}")
                .queryParam("response_type", "code")
                .queryParam("platform_id", "mp")
                .queryParam("redirect_uri", "{redirectUri}")
                .queryParam("state", "{state}")
                .queryParam("code_challenge", "{challenge}")
                .queryParam("code_challenge_method", "S256")
                .encode()
                .buildAndExpand(clientId, redirectUri, state, codeChallenge)
                .toUriString();
    }

    @Override
    public Tokens exchange(String code, String codeVerifier) {
        Map<String, String> body = credentials("authorization_code");
        body.put("code", code);
        body.put("redirect_uri", redirectUri);
        body.put("code_verifier", codeVerifier);
        if (testToken) {
            body.put("test_token", "true");
        }
        return request(body);
    }

    @Override
    public Tokens refresh(String refreshToken) {
        Map<String, String> body = credentials("refresh_token");
        body.put("refresh_token", refreshToken);
        return request(body);
    }

    private Map<String, String> credentials(String grantType) {
        Map<String, String> body = new LinkedHashMap<>();
        body.put("client_id", clientId);
        body.put("client_secret", clientSecret);
        body.put("grant_type", grantType);
        return body;
    }

    private Tokens request(Map<String, String> body) {
        TokenResponse response;
        try {
            response = api.post()
                    .uri(TOKEN_PATH)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve()
                    .body(TokenResponse.class);
        } catch (HttpClientErrorException exception) {
            if (exception.getStatusCode() == HttpStatus.TOO_MANY_REQUESTS) {
                throw new PaymentUnavailableException("Mercado Pago is rate limiting.", exception);
            }
            // Their error body echoes the request, which carries secrets: only the status is kept.
            throw new RejectedException("HTTP " + exception.getStatusCode().value());
        } catch (RestClientException exception) {
            throw new PaymentUnavailableException("Mercado Pago did not answer.", exception);
        }
        if (response == null || response.accessToken() == null || response.refreshToken() == null
                || response.publicKey() == null) {
            throw new RejectedException("The answer lacks tokens: is the offline_access scope enabled?");
        }
        return new Tokens(
                response.accessToken(),
                response.refreshToken(),
                String.valueOf(response.userId()),
                response.publicKey(),
                Duration.ofSeconds(response.expiresIn()));
    }

    record TokenResponse(
            @JsonProperty("access_token") String accessToken,
            @JsonProperty("refresh_token") String refreshToken,
            @JsonProperty("user_id") long userId,
            @JsonProperty("public_key") String publicKey,
            @JsonProperty("expires_in") long expiresIn) {}
}
