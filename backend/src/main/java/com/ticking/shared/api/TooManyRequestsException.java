package com.ticking.shared.api;

import java.time.Duration;
import org.springframework.http.HttpStatus;

/** A rate limit was reached; {@code retryAfter} is how long until the next attempt. */
public class TooManyRequestsException extends ApiException {

    private final Duration retryAfter;

    public TooManyRequestsException(Duration retryAfter) {
        super(HttpStatus.TOO_MANY_REQUESTS, "Too many attempts. Try again later.", "RATE_LIMITED");
        this.retryAfter = retryAfter;
    }

    /** Whole seconds, at least one: what goes in the Retry-After header. */
    public long retryAfterSeconds() {
        return Math.max(1, retryAfter.plusMillis(999).toSeconds());
    }
}
