package com.ticking.auth.domain;

import com.ticking.shared.api.ApiException;
import org.springframework.http.HttpStatus;

public class InvalidRefreshTokenException extends ApiException {

    public InvalidRefreshTokenException() {
        super(HttpStatus.UNAUTHORIZED, "Your session expired. Sign in again.");
    }
}
