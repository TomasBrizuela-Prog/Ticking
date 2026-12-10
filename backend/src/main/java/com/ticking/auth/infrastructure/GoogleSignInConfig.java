package com.ticking.auth.infrastructure;

import com.ticking.auth.domain.AccountService;
import com.ticking.auth.domain.RefreshTokenService;
import com.ticking.auth.domain.User;
import com.ticking.shared.api.ApiException;
import jakarta.servlet.http.HttpSession;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.oauth2.client.CommonOAuth2Provider;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;

/**
 * Google sign-in (OAuth2 / OpenID Connect). It only exists when a client id is configured;
 * without it the application starts normally and the client hides the option.
 */
@Configuration
@ConditionalOnExpression("'${ticking.auth.google.client-id:}' != ''")
class GoogleSignInConfig {

    @Bean
    ClientRegistrationRepository clientRegistrations(
            @Value("${ticking.auth.google.client-id}") String clientId,
            @Value("${ticking.auth.google.client-secret}") String clientSecret,
            @Value("${ticking.auth.frontend-url}") String frontendUrl) {
        return new InMemoryClientRegistrationRepository(CommonOAuth2Provider.GOOGLE
                .getBuilder("google")
                .clientId(clientId)
                .clientSecret(clientSecret)
                // Google redirects to the frontend origin, which proxies to this application.
                .redirectUri(frontendUrl + "/login/oauth2/code/google")
                .build());
    }

    /** The only part of the application that uses a session: it holds the OAuth2 state. */
    @Bean
    @Order(1)
    SecurityFilterChain googleSignInFilterChain(
            HttpSecurity http,
            AccountService accounts,
            RefreshTokenService refreshTokens,
            RefreshCookie refreshCookie,
            @Value("${ticking.auth.frontend-url}") String frontendUrl)
            throws Exception {
        AuthenticationSuccessHandler success = (request, response, authentication) -> {
            OidcUser identity = (OidcUser) authentication.getPrincipal();
            String target = frontendUrl + "/login?error=google";
            if (Boolean.TRUE.equals(identity.getEmailVerified())) {
                try {
                    User user = accounts.signInWithGoogle(
                            identity.getSubject(), identity.getEmail(), displayName(identity));
                    response.addHeader(
                            HttpHeaders.SET_COOKIE,
                            refreshCookie.of(refreshTokens.issue(user.getId())).toString());
                    target = frontendUrl + "/auth/callback";
                } catch (ApiException exception) {
                    target = frontendUrl + "/login?error=google_account_exists";
                }
            }
            HttpSession session = request.getSession(false);
            if (session != null) {
                session.invalidate();
            }
            response.sendRedirect(target);
        };
        return http
                .securityMatcher("/oauth2/**", "/login/oauth2/**")
                .authorizeHttpRequests(requests -> requests.anyRequest().permitAll())
                .oauth2Login(login -> login
                        .successHandler(success)
                        .failureHandler((request, response, exception) ->
                                response.sendRedirect(frontendUrl + "/login?error=google")))
                .build();
    }

    private static String displayName(OidcUser identity) {
        return identity.getFullName() != null ? identity.getFullName() : identity.getEmail();
    }
}
