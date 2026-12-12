package com.ticking.payments.api;

/** The provider answered and no payment was created, so trying again is safe. */
public class PaymentRefusedException extends RuntimeException {

    public PaymentRefusedException(String message) {
        super(message);
    }
}
