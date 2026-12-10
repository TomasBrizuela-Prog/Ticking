package com.ticking.shared.api;

import org.springframework.http.HttpStatus;

/** An expected failure that is reported to the client as problem details. */
public class ApiException extends RuntimeException {

    private final HttpStatus status;

    public ApiException(HttpStatus status, String detail) {
        super(detail);
        this.status = status;
    }

    public HttpStatus getStatus() {
        return status;
    }
}
