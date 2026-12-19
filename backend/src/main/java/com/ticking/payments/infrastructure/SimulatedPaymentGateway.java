package com.ticking.payments.infrastructure;

import com.ticking.payments.api.PaymentGateway;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Takes payments without moving money, for development and demos. It only exists in the local
 * and test profiles, so a real deployment can never sell for free. Payments live in memory; one
 * left in process is approved after a short wait.
 */
@Component
@Profile({"local", "test"})
@ConditionalOnProperty(name = "ticking.payments.gateway", havingValue = "simulated")
class SimulatedPaymentGateway implements PaymentGateway {

    private final Map<String, Simulated> payments = new ConcurrentHashMap<>();
    private final Duration pendingFor;

    SimulatedPaymentGateway(@Value("${ticking.payments.simulated-pending-for}") Duration pendingFor) {
        this.pendingFor = pendingFor;
    }

    @Override
    public String provider() {
        return "simulated";
    }

    @Override
    public Payment create(NewPayment request) {
        // The order id is the idempotency key, so it also names the payment.
        String id = "sim-" + request.orderId();
        payments.computeIfAbsent(id, key -> new Simulated(
                new Payment(
                        id,
                        request.orderId(),
                        outcome(request),
                        detail(request),
                        request.amount(),
                        request.sellerId()),
                Instant.now()));
        return find(request.sellerId(), id).orElseThrow();
    }

    @Override
    public Optional<Payment> find(UUID sellerId, String paymentId) {
        return Optional.ofNullable(payments.get(paymentId)).map(this::current);
    }

    @Override
    public List<Payment> findByOrder(UUID sellerId, UUID orderId) {
        return find(sellerId, "sim-" + orderId).map(List::of).orElse(List.of());
    }

    @Override
    public void cancel(UUID sellerId, String paymentId) {
        change(paymentId, Status.CANCELLED);
    }

    @Override
    public void refund(UUID sellerId, String paymentId, long amount) {
        // No money was moved, so there is nothing to give back.
        change(paymentId, Status.REFUNDED);
    }

    private void change(String paymentId, Status status) {
        payments.computeIfPresent(paymentId, (id, simulated) -> {
            Payment payment = simulated.payment();
            return new Simulated(
                    new Payment(id, payment.orderId(), status, null, payment.amount(), payment.sellerId()),
                    simulated.createdAt());
        });
    }

    private Payment current(Simulated simulated) {
        Payment payment = simulated.payment();
        boolean done = payment.status() == Status.PENDING
                && !simulated.createdAt().plus(pendingFor).isAfter(Instant.now());
        return done
                ? new Payment(
                        payment.id(),
                        payment.orderId(),
                        Status.APPROVED,
                        "accredited",
                        payment.amount(),
                        payment.sellerId())
                : payment;
    }

    private static Status outcome(NewPayment request) {
        return switch (String.valueOf(request.simulatedOutcome())) {
            case "rejected" -> Status.REJECTED;
            case "pending" -> Status.PENDING;
            default -> Status.APPROVED;
        };
    }

    private static String detail(NewPayment request) {
        return switch (outcome(request)) {
            case REJECTED -> "cc_rejected_other_reason";
            case PENDING -> "pending_contingency";
            default -> "accredited";
        };
    }

    private record Simulated(Payment payment, Instant createdAt) {}
}
