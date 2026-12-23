package com.ticking.payments.api;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * The payment provider. Amounts are cents. Every operation names the seller: the organization
 * whose account takes the money. Implementations talk to the provider only; what a payment does
 * to an order is decided by {@link PaymentUpdates}.
 */
public interface PaymentGateway {

    /** Recorded on each order, so it is always refunded where it was paid. */
    String provider();

    /** Whether a seller must have connected their own account before selling. */
    default boolean requiresSellerAccount() {
        return false;
    }

    /**
     * Creates the payment of an order, using the order id as idempotency key: repeating it never
     * charges twice.
     *
     * @throws PaymentRefusedException if the provider refused to create a payment
     * @throws PaymentUnavailableException if it is not known whether a payment was created
     */
    Payment create(NewPayment request);

    /** The payment as the seller's account has it now. */
    Optional<Payment> find(UUID sellerId, String paymentId);

    /** The payments of an order, for when the answer to {@link #create} was lost. */
    List<Payment> findByOrder(UUID sellerId, UUID orderId);

    /** Gives up on a payment that is still in process. */
    void cancel(UUID sellerId, String paymentId);

    /** Gives all the money of an approved payment back, fee included. Safe to repeat. */
    void refund(UUID sellerId, String paymentId, long amount);

    /**
     * {@code applicationFee} is the part of the amount that goes to the marketplace. The card is
     * null when the provider does not need one; {@code simulatedOutcome} is only read by the
     * simulated gateway.
     */
    record NewPayment(
            UUID orderId,
            UUID sellerId,
            long amount,
            long applicationFee,
            String buyerEmail,
            String description,
            Card card,
            String simulatedOutcome) {}

    /** What the provider's form returns: a one-time token, never the card number. */
    record Card(
            String token,
            String paymentMethodId,
            String issuerId,
            String identificationType,
            String identificationNumber) {}

    /**
     * {@code orderId} is null for payments that are not of an order; {@code detail} may be null;
     * {@code sellerId} is the seller it was read from; {@code refundedAmount} is what has gone back
     * so far, only read for {@link Status#PARTIALLY_REFUNDED}.
     */
    record Payment(
            String id, UUID orderId, Status status, String detail, long amount, UUID sellerId, long refundedAmount) {

        public Payment(String id, UUID orderId, Status status, String detail, long amount, UUID sellerId) {
            this(id, orderId, status, detail, amount, sellerId, 0);
        }
    }

    enum Status {
        APPROVED,
        PENDING,
        REJECTED,
        CANCELLED,
        REFUNDED,
        /** Approved, with part of the money given back at the provider. */
        PARTIALLY_REFUNDED
    }
}
