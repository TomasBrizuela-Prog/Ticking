package com.ticking.payments.api;

import com.ticking.payments.domain.SellerConnection;
import com.ticking.payments.domain.SellerStore;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

/** What other modules may ask about who can sell. */
@Component
@RequiredArgsConstructor
public class SellerDirectory {

    private final ObjectProvider<PaymentGateway> gateway;
    private final SellerStore sellers;

    /** Whether the organization can publish events and take payments for them. */
    public boolean canSell(UUID organizationId) {
        PaymentGateway payments = gateway.getIfAvailable();
        if (payments == null) {
            return false;
        }
        return !payments.requiresSellerAccount()
                || sellers.find(organizationId)
                        .map(connection -> connection.status() == SellerConnection.Status.CONNECTED)
                        .orElse(false);
    }

    /** The key the payment form of the organization's sales is drawn with. It is not a secret. */
    public Optional<String> publicKey(UUID organizationId) {
        return sellers.find(organizationId).map(SellerConnection::publicKey);
    }
}
