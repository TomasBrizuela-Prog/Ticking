package com.ticking.orders.domain;

import com.ticking.shared.api.Schedulers;
import com.ticking.payments.api.PaymentGateway;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.UUID;
import java.util.function.Consumer;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Re-checks every order waiting for a payment, so their state does not depend on the provider
 * being able to call us. Also finishes refunds that could not be made.
 */
@Slf4j
@Service
public class PaymentReconciliation {

    /** After this long, an attempt the provider knows nothing about never reached it. */
    private static final Duration LOST_AFTER = Duration.ofMinutes(2);

    private final OrderStore orders;
    private final OrderPayments updates;
    private final ObjectProvider<PaymentGateway> gateway;
    private final Duration pendingLimit;

    PaymentReconciliation(
            OrderStore orders,
            OrderPayments updates,
            ObjectProvider<PaymentGateway> gateway,
            @Value("${ticking.payments.pending-limit}") Duration pendingLimit) {
        this.orders = orders;
        this.updates = updates;
        this.gateway = gateway;
        this.pendingLimit = pendingLimit;
    }

    @Scheduled(
            scheduler = Schedulers.PROVIDER,
            fixedDelayString = "${ticking.payments.reconciliation-interval}",
            initialDelayString = "${ticking.payments.reconciliation-interval}")
    public void reconcile() {
        PaymentGateway payments = gateway.getIfAvailable();
        if (payments != null) {
            each(Order.Status.PAYMENT_PENDING, orderId -> check(payments, orderId));
        }
        each(Order.Status.REFUND_PENDING, updates::settle);
    }

    /** One order at a time, so a failure only delays its own. */
    private void each(Order.Status status, Consumer<UUID> work) {
        for (UUID orderId : orders.findIdsByStatus(status)) {
            try {
                work.accept(orderId);
            } catch (RuntimeException failure) {
                log.warn("Could not reconcile order {}: {}", orderId, failure.getMessage());
            }
        }
    }

    private void check(PaymentGateway payments, UUID orderId) {
        Order order = orders.find(orderId).orElseThrow();
        if (!payments.provider().equals(order.payment().provider())) {
            return;
        }
        refresh(payments, order);
        updates.settle(orderId);
        giveUpIfTooLate(payments, orders.find(orderId).orElseThrow());
    }

    private void refresh(PaymentGateway payments, Order order) {
        if (order.payment().id() != null) {
            payments.find(order.organizationId(), order.payment().id()).ifPresent(updates::apply);
            return;
        }
        // The answer to creating it was lost: an approved one, if any, wins.
        payments.findByOrder(order.organizationId(), order.id()).stream()
                .min(Comparator.comparing(PaymentGateway.Payment::status))
                .ifPresentOrElse(updates::apply, () -> {
                    if (olderThan(order, LOST_AFTER)) {
                        updates.abandon(order.id(), "not_created");
                    }
                });
    }

    private void giveUpIfTooLate(PaymentGateway payments, Order order) {
        boolean waiting = order.status() == Order.Status.PAYMENT_PENDING && order.payment().id() != null;
        if (waiting && olderThan(order, pendingLimit)) {
            payments.cancel(order.organizationId(), order.payment().id());
            payments.find(order.organizationId(), order.payment().id()).ifPresent(updates::apply);
        }
    }

    private static boolean olderThan(Order order, Duration age) {
        return order.payment().startedAt().plus(age).isBefore(Instant.now());
    }
}
