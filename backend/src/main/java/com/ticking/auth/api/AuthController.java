package com.ticking.auth.api;

import com.ticking.auth.domain.AccountService;
import com.ticking.auth.domain.EmailVerification;
import com.ticking.auth.domain.PasswordResets;
import com.ticking.auth.domain.InvalidRefreshTokenException;
import com.ticking.auth.domain.RefreshTokenService;
import com.ticking.auth.domain.User;
import com.ticking.auth.infrastructure.AccessTokenIssuer;
import com.ticking.auth.infrastructure.RefreshCookie;
import com.ticking.shared.api.RateLimited;
import com.ticking.shared.api.RateLimiter;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * The access token travels in the response body and is kept in memory by the client. The
 * refresh token only travels in an HttpOnly cookie, out of reach of scripts.
 */
@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
class AuthController {

    private final AccountService accounts;
    private final RateLimiter rateLimiter;
    private final EmailVerification verification;
    private final PasswordResets passwordResets;
    private final UserScope scope;
    private final RefreshTokenService refreshTokens;
    private final AccessTokenIssuer accessTokens;
    private final RefreshCookie refreshCookie;
    private final ObjectProvider<ClientRegistrationRepository> oauthClients;

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    @RateLimited("register")
    TokenResponse register(@Valid @RequestBody AuthRequests.Register request, HttpServletResponse response) {
        User user = accounts.register(request.email(), request.displayName(), request.password());
        return signIn(user, refreshTokens.issue(user.getId()), response);
    }

    @PostMapping("/login")
    @RateLimited("login")
    TokenResponse login(@Valid @RequestBody AuthRequests.Login request, HttpServletResponse response) {
        rateLimiter.checkAccount("login", request.email());
        User user = accounts.authenticate(request.email(), request.password());
        return signIn(user, refreshTokens.issue(user.getId()), response);
    }

    @PostMapping("/refresh")
    TokenResponse refresh(
            @CookieValue(name = RefreshCookie.NAME, required = false) String token, HttpServletResponse response) {
        try {
            RefreshTokenService.Rotation rotation = refreshTokens.rotate(token);
            return signIn(accounts.get(rotation.userId()), rotation.refreshToken(), response);
        } catch (InvalidRefreshTokenException exception) {
            response.addHeader(HttpHeaders.SET_COOKIE, refreshCookie.clear().toString());
            throw exception;
        }
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void logout(
            @CookieValue(name = RefreshCookie.NAME, required = false) String token, HttpServletResponse response) {
        refreshTokens.revoke(token);
        response.addHeader(HttpHeaders.SET_COOKIE, refreshCookie.clear().toString());
    }

    /** Works without a session: the link may be opened on another device. */
    @PostMapping("/verification/confirm")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void confirmEmail(@Valid @RequestBody AuthRequests.Verification request) {
        verification.confirm(request.token());
    }

    @PostMapping("/verification/resend")
    @PreAuthorize("hasAuthority('account:manage:own')")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @RateLimited("verification-resend")
    void resendVerification(Authentication authentication) {
        verification.send(scope.userId(authentication));
    }

    @PostMapping("/password-reset")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @RateLimited("password-reset")
    void requestPasswordReset(@Valid @RequestBody AuthRequests.ResetRequest request) {
        rateLimiter.checkAccount("password-reset", request.email());
        passwordResets.request(request.email());
    }

    @PostMapping("/password-reset/confirm")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void resetPassword(@Valid @RequestBody AuthRequests.NewPassword request) {
        passwordResets.reset(request.token(), request.password());
    }

    /** Lets the client hide sign-in options that are not configured. */
    @GetMapping("/providers")
    Providers providers() {
        return new Providers(oauthClients.getIfAvailable() != null);
    }

    private TokenResponse signIn(User user, String refreshToken, HttpServletResponse response) {
        response.addHeader(HttpHeaders.SET_COOKIE, refreshCookie.of(refreshToken).toString());
        return new TokenResponse(accessTokens.issue(user), accessTokens.lifetime().toSeconds());
    }

    record TokenResponse(String accessToken, long expiresIn) {}

    record Providers(boolean google) {}
}
