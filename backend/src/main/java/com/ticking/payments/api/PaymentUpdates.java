package com.ticking.payments.api;

import java.util.Optional;
import java.util.UUID;

/**
 * What a payment does to what it pays for. Implemented by the orders module; the checkout, the
 * webhook and the reconciliation job all go through it.
 */
public interface PaymentUpdates {

    /**
     * Applies the current state of a payment, as read from the provider. Applying the same state
     * twice, or an outdated one, changes nothing. Joins the caller's transaction if there is one.
     *
     * @return false if nothing was done because the payment does not belong to a known order of
     *     that seller; the caller must not treat the notification as processed then
     */
    boolean apply(PaymentGateway.Payment payment);

    /** The seller of the order that this payment was made for, as stored when the payment was created. */
    Optional<UUID> sellerOf(String paymentId);

    /**
     * Gives back money that the order owes, if any. Call it once the changes are committed: it
     * talks to the provider.
     */
    void settle(UUID orderId);
}
