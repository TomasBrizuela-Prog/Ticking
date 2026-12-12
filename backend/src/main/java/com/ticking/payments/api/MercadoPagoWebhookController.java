package com.ticking.payments.api;

import com.mercadopago.exceptions.MPInvalidWebhookSignatureException;
import com.mercadopago.webhook.WebhookSignatureValidator;
import com.ticking.payments.domain.PaymentNotifications;
import com.ticking.shared.api.ApiException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Mercado Pago's notifications. Only the signature and the payment id of a notification are
 * used; the state of the payment is always asked to their API.
 */
@Slf4j
@RestController
class MercadoPagoWebhookController {

    private final PaymentNotifications notifications;
    private final String secret;

    MercadoPagoWebhookController(
            PaymentNotifications notifications,
            @Value("${ticking.payments.mercadopago.webhook-secret}") String secret) {
        this.notifications = notifications;
        this.secret = secret;
    }

    @PostMapping("/api/payments/webhooks/mercadopago")
    void receive(
            @RequestParam(name = "data.id", required = false) String paymentId,
            @RequestParam(name = "type", required = false) String type,
            @RequestHeader(name = "x-signature", required = false) String signature,
            @RequestHeader(name = "x-request-id", required = false) String requestId) {
        verify(signature, requestId, paymentId);
        if ("payment".equals(type) && paymentId != null) {
            notifications.handle(paymentId);
        }
    }

    private void verify(String signature, String requestId, String paymentId) {
        if (secret.isBlank()) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Webhooks are not configured.");
        }
        try {
            WebhookSignatureValidator.validate(signature, requestId, paymentId, secret);
        } catch (MPInvalidWebhookSignatureException exception) {
            log.warn("Rejected a webhook with an invalid signature");
            throw new ApiException(HttpStatus.UNAUTHORIZED, "The signature is not valid.");
        }
    }
}
