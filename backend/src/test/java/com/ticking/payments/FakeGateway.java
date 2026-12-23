package com.ticking.payments;

import com.ticking.payments.api.PaymentGateway;
import com.ticking.payments.api.PaymentRefusedException;
import com.ticking.payments.api.PaymentUnavailableException;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/** A provider in memory whose answers and failures each test chooses. */
public class FakeGateway implements PaymentGateway {

    private final Map<String, Payment> payments = new ConcurrentHashMap<>();
    final List<String> refunded = new CopyOnWriteArrayList<>();

    /** How new payments come out. */
    volatile Status answer;
    volatile boolean refuse;
    /** The payment is created but the answer does not arrive. */
    volatile boolean loseAnswer;
    /** Nothing gets through. */
    volatile boolean unreachable;
    volatile boolean refundsFail;
    /** Behaves as a marketplace: each seller connects their account. */
    volatile boolean sellerAccounts;
    /** The requests received and the seller each refund was made with. */
    final List<NewPayment> requests = new CopyOnWriteArrayList<>();
    final List<UUID> refundSellers = new CopyOnWriteArrayList<>();

    void reset() {
        refunded.clear();
        refundSellers.clear();
        answer = Status.APPROVED;
        refuse = false;
        loseAnswer = false;
        unreachable = false;
        refundsFail = false;
        sellerAccounts = false;
    }

    /** A payment the provider has, as if it had been made outside TICKING's own calls. */
    void register(Payment payment) {
        payments.put(payment.id(), payment);
    }

    /** The payment of an order. */
    String of(UUID orderId) {
        return findByOrder(null, orderId).get(0).id();
    }

    /** The provider changes its mind; returns the payment id. */
    String decide(UUID orderId, Status status) {
        String id = of(orderId);
        change(id, status);
        return id;
    }

    @Override
    public String provider() {
        return "fake";
    }

    @Override
    public boolean requiresSellerAccount() {
        return sellerAccounts;
    }

    @Override
    public Payment create(NewPayment request) {
        requests.add(request);
        if (refuse) {
            throw new PaymentRefusedException("Refused.");
        }
        if (unreachable) {
            throw new PaymentUnavailableException("Unreachable.", null);
        }
        Payment payment = new Payment(
                "fake-" + UUID.randomUUID(), request.orderId(), answer, "detail", request.amount(), request.sellerId());
        payments.put(payment.id(), payment);
        if (loseAnswer) {
            throw new PaymentUnavailableException("The answer was lost.", null);
        }
        return payment;
    }

    @Override
    public Optional<Payment> find(UUID sellerId, String paymentId) {
        // As with their API, an account only sees its own payments.
        return Optional.ofNullable(payments.get(paymentId))
                .filter(payment -> sellerId == null || sellerId.equals(payment.sellerId()));
    }

    @Override
    public List<Payment> findByOrder(UUID sellerId, UUID orderId) {
        return payments.values().stream()
                .filter(payment -> payment.orderId().equals(orderId))
                .filter(payment -> sellerId == null || sellerId.equals(payment.sellerId()))
                .toList();
    }

    @Override
    public void cancel(UUID sellerId, String paymentId) {
        change(paymentId, Status.CANCELLED);
    }

    @Override
    public void refund(UUID sellerId, String paymentId, long amount) {
        if (refundsFail) {
            throw new PaymentUnavailableException("Cannot refund now.", null);
        }
        // Repeating a refund does nothing, as with the real provider.
        Payment payment = payments.get(paymentId);
        if (payment != null && payment.status() != Status.REFUNDED) {
            refunded.add(paymentId);
            refundSellers.add(sellerId);
            change(paymentId, Status.REFUNDED);
        }
    }

    private void change(String paymentId, Status status) {
        payments.computeIfPresent(paymentId, (id, payment) ->
                new Payment(id, payment.orderId(), status, "detail", payment.amount(), payment.sellerId()));
    }
}
