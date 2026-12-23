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

    /**
     * The seller is the one of the order this payment was created for. Only a payment that no order
     * knows yet falls back to the account id in the body, which is read to find the payment and
     * is checked against the order afterwards. Nothing else in the request names a seller.
     */
    public void handle(String paymentId, String accountId) {
        PaymentGateway payments = gateway.getIfAvailable();
        if (payments == null) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Payments are not available.");
        }
        UUID seller = updates.sellerOf(paymentId)
                .or(() -> accountId == null ? java.util.Optional.empty() : sellers.organizationOfAccount(accountId))
                .orElse(null);
        if (seller == null && payments.requiresSellerAccount()) {
            return;
        }
        PaymentGateway.Payment payment = current(payments, seller, paymentId);
        if (payment == null || payment.orderId() == null) {
            return;
        }
        // Recorded in the transaction that applies it: a failure, or a payment that no order of
        // that seller could take, undoes the record and leaves the notification to be sent again.
        transaction.executeWithoutResult(status -> {
            if (processed.add(payment.id(), payment.status()) && !updates.apply(payment)) {
                status.setRollbackOnly();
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
