package com.ticking.payments.api;

import com.mercadopago.exceptions.MPInvalidWebhookSignatureException;
import com.mercadopago.webhook.WebhookSignatureValidator;
import com.ticking.payments.domain.PaymentNotifications;
import com.ticking.shared.api.ApiException;
import java.util.Map;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Mercado Pago's notifications. Nothing in a notification is trusted beyond its
 * signature: it only says which payment to look up, and in whose account. The state of the
 * payment is always asked to their API.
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
            @RequestParam(name = "seller", required = false) UUID seller,
            @RequestBody(required = false) Map<String, Object> body,
            @RequestHeader(name = "x-signature", required = false) String signature,
            @RequestHeader(name = "x-request-id", required = false) String requestId) {
        verify(signature, requestId, paymentId);
        if ("payment".equals(type) && paymentId != null) {
            Object account = body == null ? null : body.get("user_id");
            notifications.handle(paymentId, seller, account == null ? null : String.valueOf(account));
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
