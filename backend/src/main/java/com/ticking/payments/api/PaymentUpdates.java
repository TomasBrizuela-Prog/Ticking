package com.ticking.payments.api;

import java.util.UUID;

/**
 * What a payment does to what it pays for. Implemented by the orders module; the checkout, the
 * webhook and the reconciliation job all go through it.
 */
public interface PaymentUpdates {

    /**
     * Applies the current state of a payment, as read from the provider. Applying the same state
     * twice, or an outdated one, changes nothing. Joins the caller's transaction if there is one.
     */
    void apply(PaymentGateway.Payment payment);

    /**
     * Gives back money that the order owes, if any. Call it once the changes are committed: it
     * talks to the provider.
     */
    void settle(UUID orderId);
}
