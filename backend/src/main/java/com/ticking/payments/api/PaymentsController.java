package com.ticking.payments.api;

import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
class PaymentsController {

    private final ObjectProvider<PaymentGateway> gateway;

    /** Which payment form the checkout draws. The public key comes with each order. */
    @GetMapping("/api/payments/config")
    PaymentsConfig config() {
        PaymentGateway payments = gateway.getIfAvailable();
        return new PaymentsConfig(payments == null ? "none" : payments.provider());
    }

    record PaymentsConfig(String provider) {}
}
