package com.ticking.orders.domain;

import com.ticking.auth.api.AccountDirectory;
import com.ticking.auth.api.VerifiedAccounts;
import com.ticking.payments.api.PaymentGateway;
import com.ticking.payments.api.PaymentRefusedException;
import com.ticking.payments.api.PaymentUnavailableException;
import com.ticking.payments.api.SellerDirectory;
import com.ticking.queue.api.QueueGate;
import com.ticking.reservations.api.SeatHolds;
import com.ticking.shared.api.ApiException;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Pays an order. The attempt is committed before talking to the provider, so no database lock is
 * held meanwhile and a crash leaves something the reconciliation job can finish.
 */
@Slf4j
@Service
public class PaymentCheckout {

    private final OrderStore orders;
    private final OrderPayments updates;
    private final SeatHolds holds;
    private final VerifiedAccounts accounts;
    private final AccountDirectory directory;
    private final ObjectProvider<PaymentGateway> gateway;
    private final TransactionTemplate transaction;
    private final Duration pendingLimit;
    private final SellerDirectory sellers;
    private final RefundTasks refunds;
    private final QueueGate queue;

    PaymentCheckout(
            OrderStore orders,
            OrderPayments updates,
            SeatHolds holds,
            VerifiedAccounts accounts,
            AccountDirectory directory,
            ObjectProvider<PaymentGateway> gateway,
            TransactionTemplate transaction,
            @Value("${ticking.payments.pending-limit}") Duration pendingLimit,
            SellerDirectory sellers,
            RefundTasks refunds,
            QueueGate queue) {
        this.orders = orders;
        this.updates = updates;
        this.holds = holds;
        this.accounts = accounts;
        this.directory = directory;
        this.gateway = gateway;
        this.transaction = transaction;
        this.pendingLimit = pendingLimit;
        this.sellers = sellers;
        this.refunds = refunds;
        this.queue = queue;
    }

    /** What the buyer sends: never an amount. */
    public record Request(String buyerEmail, PaymentGateway.Card card, String simulatedOutcome) {}

    /** Paying an order that already has a payment only checks how it is going. */
    public Order pay(UUID userId, UUID orderId, Request request, String admission) {
        PaymentGateway payments = paymentGateway();
        String buyerEmail = accountEmail(userId, request.buyerEmail());
        Order attempt = transaction.execute(status -> start(userId, orderId, buyerEmail, payments, admission));
        if (attempt == null) {
            return verify(userId, orderId);
        }
        try {
            updates.apply(payments.create(new PaymentGateway.NewPayment(
                    orderId,
                    attempt.organizationId(),
                    attempt.total(),
                    attempt.serviceFee(),
                    buyerEmail,
                    "Entradas para " + attempt.eventName(),
                    request.card(),
                    request.simulatedOutcome())));
        } catch (PaymentRefusedException exception) {
            log.warn("The payment of order {} was refused: {}", orderId, exception.getMessage());
            updates.abandon(orderId, "refused");
        } catch (PaymentUnavailableException exception) {
            // It may have been created: the reconciliation job looks for it.
            log.warn("Unknown outcome paying order {}: {}", orderId, exception.getMessage());
        }
        return verify(userId, orderId);
    }

    /**
     * The tickets and the receipt go to the e-mail of the account, which it proved to read to be
     * allowed to pay. Another address is refused, so nobody can send mail to a third party.
     */
    private String accountEmail(UUID userId, String requested) {
        String email = directory.emailOf(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "This account no longer exists."));
        if (requested != null && !requested.isBlank() && !requested.strip().equalsIgnoreCase(email)) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "Tickets are sent to the e-mail of your account.");
        }
        return email;
    }

    /** Asks the provider how a pending payment is going and applies the answer. */
    public Order verify(UUID userId, UUID orderId) {
        Order order = OrderService.ownedBy(orders.find(orderId).orElseThrow(OrderService::notFound), userId);
        PaymentGateway payments = gateway.getIfAvailable();
        String paymentId = order.payment().id();
        if (payments != null && paymentId != null && payments.provider().equals(order.payment().provider())) {
            try {
                payments.find(order.organizationId(), paymentId).ifPresent(updates::apply);
            } catch (PaymentUnavailableException exception) {
                log.warn("Could not verify order {}: {}", orderId, exception.getMessage());
            }
        }
        updates.settle(orderId);
        return orders.find(orderId).orElseThrow();
    }

    /** Null when there is nothing to create: the order already has its payment, or one on the way. */
    private Order start(
            UUID userId, UUID orderId, String buyerEmail, PaymentGateway payments, String admission) {
        Order order =
                OrderService.ownedBy(orders.findForUpdate(orderId).orElseThrow(OrderService::notFound), userId);
        if (order.status() == Order.Status.REJECTED) {
            throw new ApiException(HttpStatus.CONFLICT, "That payment was rejected. Start a new one.");
        }
        if (order.status() != Order.Status.PENDING) {
            return null;
        }
        if (!accounts.isVerified(userId)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Verify your e-mail before paying.");
        }
        queue.requireAdmission(userId, order.performanceId(), admission);
        if (refunds.isCancelled(order.performanceId())) {
            throw new ApiException(HttpStatus.GONE, "That performance was cancelled.");
        }
        if (!sellers.canSell(order.organizationId())) {
            throw new ApiException(HttpStatus.CONFLICT, "Ticket sales of this event are paused.");
        }
        holds.lockActive(order.holdId(), userId).orElseThrow(OrderService::expired);
        holds.startPayment(order.holdId(), Instant.now().plus(pendingLimit));
        orders.markPaymentStarted(orderId, buyerEmail, payments.provider());
        return order;
    }

    private PaymentGateway paymentGateway() {
        PaymentGateway payments = gateway.getIfAvailable();
        if (payments == null) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Payments are not available yet.");
        }
        return payments;
    }
}
