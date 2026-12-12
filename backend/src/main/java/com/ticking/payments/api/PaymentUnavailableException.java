package com.ticking.payments.api;

/** The provider did not answer properly: the operation may or may not have happened. */
public class PaymentUnavailableException extends RuntimeException {

    public PaymentUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
