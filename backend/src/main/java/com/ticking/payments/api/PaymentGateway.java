package com.ticking.payments.api;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * The payment provider. Amounts are cents. Implementations talk to the provider only; what a
 * payment does to an order is decided by {@link PaymentUpdates}.
 */
public interface PaymentGateway {

    /** Recorded on each order, so it is always refunded where it was paid. */
    String provider();

    /**
     * Creates the payment of an order, using the order id as idempotency key: repeating it never
     * charges twice.
     *
     * @throws PaymentRefusedException if the provider refused to create a payment
     * @throws PaymentUnavailableException if it is not known whether a payment was created
     */
    Payment create(NewPayment request);

    /** The payment as the provider has it now. */
    Optional<Payment> find(String paymentId);

    /** The payments of an order, for when the answer to {@link #create} was lost. */
    List<Payment> findByOrder(UUID orderId);

    /** Gives up on a payment that is still in process. */
    void cancel(String paymentId);

    /** Gives all the money of an approved payment back. Safe to repeat. */
    void refund(String paymentId, long amount);

    /**
     * The card is null when the provider does not need one; {@code simulatedOutcome} is only read
     * by the simulated gateway.
     */
    record NewPayment(
            UUID orderId, long amount, String buyerEmail, String description, Card card, String simulatedOutcome) {}

    /** What the provider's form returns: a one-time token, never the card number. */
    record Card(
            String token,
            String paymentMethodId,
            String issuerId,
            String identificationType,
            String identificationNumber) {}

    /** {@code orderId} is null for payments that are not of an order; {@code detail} may be null. */
    record Payment(String id, UUID orderId, Status status, String detail, long amount) {}

    enum Status {
        APPROVED,
        PENDING,
        REJECTED,
        CANCELLED,
        REFUNDED
    }
}
