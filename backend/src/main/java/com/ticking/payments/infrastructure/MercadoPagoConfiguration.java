package com.ticking.payments.infrastructure;

import com.mercadopago.MercadoPagoConfig;
import com.mercadopago.client.payment.PaymentClient;
import com.mercadopago.client.payment.PaymentRefundClient;
import com.ticking.payments.api.PaymentGateway;
import com.ticking.payments.domain.MarketplaceOAuth;
import com.ticking.payments.domain.SecretCipher;
import com.ticking.payments.domain.SellerConnections;
import java.time.Duration;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/** Selected with {@code ticking.payments.gateway=mercadopago}; needs the application's credentials. */
@Configuration
@ConditionalOnProperty(name = "ticking.payments.gateway", havingValue = "mercadopago")
class MercadoPagoConfiguration {

    private static final int CONNECT_TIMEOUT_MS = 5_000;
    private static final int READ_TIMEOUT_MS = 20_000;

    @Bean
    PaymentGateway mercadoPagoPaymentGateway(
            ObjectProvider<SellerConnections> sellers,
            @Value("${ticking.payments.mercadopago.notification-url}") String notificationUrl) {
        MercadoPagoConfig.setConnectionTimeout(CONNECT_TIMEOUT_MS);
        MercadoPagoConfig.setSocketTimeout(READ_TIMEOUT_MS);
        // Looked up on each call: the connections themselves ask the gateway what it requires.
        return new MercadoPagoPaymentGateway(
                new PaymentClient(),
                new PaymentRefundClient(),
                organizationId -> sellers.getObject().accessToken(organizationId),
                notificationUrl);
    }

    @Bean
    MarketplaceOAuth mercadoPagoOAuth(
            SecretCipher cipher,
            @Value("${ticking.payments.mercadopago.client-id}") String clientId,
            @Value("${ticking.payments.mercadopago.client-secret}") String clientSecret,
            @Value("${ticking.payments.mercadopago.redirect-uri}") String redirectUri,
            @Value("${ticking.payments.mercadopago.test-token}") boolean testToken) {
        if (clientId.isBlank() || clientSecret.isBlank() || !cipher.isConfigured()) {
            throw new IllegalStateException("Mercado Pago needs TICKING_MERCADOPAGO_CLIENT_ID, "
                    + "TICKING_MERCADOPAGO_CLIENT_SECRET and TICKING_ENCRYPTION_KEY.");
        }
        SimpleClientHttpRequestFactory timeouts = new SimpleClientHttpRequestFactory();
        timeouts.setConnectTimeout(Duration.ofMillis(CONNECT_TIMEOUT_MS));
        timeouts.setReadTimeout(Duration.ofMillis(READ_TIMEOUT_MS));
        RestClient api = RestClient.builder()
                .baseUrl("https://api.mercadopago.com")
                .requestFactory(timeouts)
                .build();
        return new HttpMarketplaceOAuth(api, clientId, clientSecret, redirectUri, testToken);
    }
}
