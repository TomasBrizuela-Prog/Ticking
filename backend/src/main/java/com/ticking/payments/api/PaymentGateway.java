package com.ticking.payments.api;

import java.util.UUID;

/** Charges a buyer. Mercado Pago will be an implementation of this. */
public interface PaymentGateway {

    /** Whether the payment was approved. Must be safe to repeat for the same order. */
    boolean charge(Charge charge);

    /** Gives the money of an approved charge back. Must be safe to repeat for the same order. */
    void refund(UUID orderId, long amount);

    /** The amount is in cents. {@code simulateRejection} is only read by the simulated gateway. */
    record Charge(UUID orderId, long amount, String buyerEmail, boolean simulateRejection) {}
}
