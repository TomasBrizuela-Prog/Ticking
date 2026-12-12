package com.ticking.payments.infrastructure;

import com.mercadopago.MercadoPagoConfig;
import com.mercadopago.client.payment.PaymentClient;
import com.mercadopago.client.payment.PaymentRefundClient;
import com.ticking.payments.api.PaymentGateway;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Selected with {@code ticking.payments.gateway=mercadopago}; needs the credentials. */
@Configuration
@ConditionalOnProperty(name = "ticking.payments.gateway", havingValue = "mercadopago")
class MercadoPagoConfiguration {

    private static final int CONNECT_TIMEOUT_MS = 5_000;
    private static final int READ_TIMEOUT_MS = 20_000;

    @Bean
    PaymentGateway mercadoPagoPaymentGateway(
            @Value("${ticking.payments.mercadopago.access-token}") String accessToken,
            @Value("${ticking.payments.mercadopago.public-key}") String publicKey,
            @Value("${ticking.payments.mercadopago.notification-url}") String notificationUrl) {
        if (accessToken.isBlank() || publicKey.isBlank()) {
            throw new IllegalStateException(
                    "Mercado Pago needs TICKING_MERCADOPAGO_ACCESS_TOKEN and TICKING_MERCADOPAGO_PUBLIC_KEY.");
        }
        MercadoPagoConfig.setAccessToken(accessToken);
        MercadoPagoConfig.setConnectionTimeout(CONNECT_TIMEOUT_MS);
        MercadoPagoConfig.setSocketTimeout(READ_TIMEOUT_MS);
        return new MercadoPagoPaymentGateway(new PaymentClient(), new PaymentRefundClient(), notificationUrl);
    }
}
