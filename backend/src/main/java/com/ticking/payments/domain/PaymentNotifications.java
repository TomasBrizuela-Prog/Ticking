package com.ticking.payments.domain;

import com.ticking.payments.api.PaymentGateway;
import com.ticking.payments.api.PaymentUnavailableException;
import com.ticking.payments.api.PaymentUpdates;
import com.ticking.shared.api.ApiException;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/** Handles the notice that a payment changed. */
@Service
@RequiredArgsConstructor
public class PaymentNotifications {

    private final ObjectProvider<PaymentGateway> gateway;
    private final NotificationStore processed;
    private final PaymentUpdates updates;
    private final TransactionTemplate transaction;

    private final SellerStore sellers;

    /** The seller comes in the notification URL; their account id in the body is the fallback. */
    public void handle(String paymentId, UUID sellerId, String accountId) {
        PaymentGateway payments = gateway.getIfAvailable();
        if (payments == null) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Payments are not available.");
        }
        UUID seller = sellerId != null || accountId == null
                ? sellerId
                : sellers.organizationOfAccount(accountId).orElse(null);
        if (seller == null && payments.requiresSellerAccount()) {
            return;
        }
        PaymentGateway.Payment payment = current(payments, seller, paymentId);
        if (payment == null || payment.orderId() == null) {
            return;
        }
        // Recorded in the transaction that applies it: a failure leaves it to be sent again.
        transaction.executeWithoutResult(status -> {
            if (processed.add(payment.id(), payment.status())) {
                updates.apply(payment);
            }
        });
        updates.settle(payment.orderId());
    }

    private static PaymentGateway.Payment current(PaymentGateway payments, UUID sellerId, String paymentId) {
        try {
            return payments.find(sellerId, paymentId).orElse(null);
        } catch (PaymentUnavailableException exception) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, "The payment could not be verified yet.");
        }
    }
}
