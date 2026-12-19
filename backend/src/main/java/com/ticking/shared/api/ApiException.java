package com.ticking.shared.api;

import org.springframework.http.HttpStatus;

/** An expected failure that is reported to the client as problem details. */
public class ApiException extends RuntimeException {

    private final HttpStatus status;
    private final String code;

    public ApiException(HttpStatus status, String detail) {
        this(status, detail, null);
    }

    /** A code lets clients tell apart errors that share a status. */
    public ApiException(HttpStatus status, String detail, String code) {
        super(detail);
        this.status = status;
        this.code = code;
    }

    public String getCode() {
        return code;
    }

    public HttpStatus getStatus() {
        return status;
    }
}
