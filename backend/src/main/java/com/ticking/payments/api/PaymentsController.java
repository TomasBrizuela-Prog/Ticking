package com.ticking.payments.api;

import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
class PaymentsController {

    private final ObjectProvider<PaymentGateway> gateway;

    @Value("${ticking.payments.mercadopago.public-key}")
    private String publicKey;

    /** What the checkout needs to draw its payment form. The public key is not a secret. */
    @GetMapping("/api/payments/config")
    PaymentsConfig config() {
        PaymentGateway payments = gateway.getIfAvailable();
        String provider = payments == null ? "none" : payments.provider();
        return new PaymentsConfig(provider, "mercadopago".equals(provider) ? publicKey : null);
    }

    record PaymentsConfig(String provider, String publicKey) {}
}
