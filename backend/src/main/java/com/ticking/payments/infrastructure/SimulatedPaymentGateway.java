package com.ticking.payments.infrastructure;

import com.ticking.payments.api.PaymentGateway;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Approves payments without moving money, for development and demos. It is off unless
 * {@code ticking.payments.simulated} is true, so a real deployment cannot sell for free.
 */
@Component
@ConditionalOnProperty(name = "ticking.payments.simulated", havingValue = "true")
class SimulatedPaymentGateway implements PaymentGateway {

    @Override
    public boolean charge(Charge charge) {
        return !charge.simulateRejection();
    }

    @Override
    public void refund(UUID orderId, long amount) {
        // No money was moved, so there is nothing to give back.
    }
}
