package com.ticking.auth.infrastructure;

import com.ticking.auth.domain.RefreshTokenService;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

/** The cookie that carries the refresh token, only sent to the auth endpoints. */
@Component
public class RefreshCookie {

    public static final String NAME = "ticking_refresh";

    private final Duration lifetime;
    private final boolean secure;

    RefreshCookie(RefreshTokenService refreshTokens, @Value("${ticking.auth.secure-cookies}") boolean secure) {
        this.lifetime = refreshTokens.lifetime();
        this.secure = secure;
    }

    public ResponseCookie of(String token) {
        return build(token, lifetime);
    }

    public ResponseCookie clear() {
        return build("", Duration.ZERO);
    }

    private ResponseCookie build(String value, Duration maxAge) {
        return ResponseCookie.from(NAME, value)
                .httpOnly(true)
                .secure(secure)
                .sameSite("Strict")
                .path("/api/auth")
                .maxAge(maxAge)
                .build();
    }
}
