package com.ticking.payments.infrastructure;

import com.mercadopago.client.common.IdentificationRequest;
import com.mercadopago.client.payment.PaymentClient;
import com.mercadopago.client.payment.PaymentCreateRequest;
import com.mercadopago.client.payment.PaymentPayerRequest;
import com.mercadopago.client.payment.PaymentRefundClient;
import com.mercadopago.core.MPRequestOptions;
import com.mercadopago.exceptions.MPApiException;
import com.mercadopago.exceptions.MPException;
import com.mercadopago.net.MPSearchRequest;
import com.ticking.payments.api.PaymentGateway;
import com.ticking.payments.api.PaymentRefusedException;
import com.ticking.payments.api.PaymentUnavailableException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/** Payments through Mercado Pago's Payments API, with their official SDK. */
class MercadoPagoPaymentGateway implements PaymentGateway {

    private static final String IDEMPOTENCY_HEADER = "X-Idempotency-Key";
    /** Answers that say nothing about whether the payment exists. */
    private static final Set<Integer> UNKNOWN_OUTCOME = Set.of(408, 409, 423, 429);

    private final PaymentClient payments;
    private final PaymentRefundClient refunds;
    private final String notificationUrl;

    MercadoPagoPaymentGateway(PaymentClient payments, PaymentRefundClient refunds, String notificationUrl) {
        this.payments = payments;
        this.refunds = refunds;
        this.notificationUrl = notificationUrl;
    }

    @Override
    public String provider() {
        return "mercadopago";
    }

    @Override
    public Payment create(NewPayment request) {
        Card card = request.card();
        if (card == null) {
            throw new PaymentRefusedException("A card is required.");
        }
        PaymentCreateRequest body = PaymentCreateRequest.builder()
                .transactionAmount(toPesos(request.amount()))
                .token(card.token())
                .paymentMethodId(card.paymentMethodId())
                .issuerId(card.issuerId())
                // A single installment: the price shown is the price paid.
                .installments(1)
                .description(request.description())
                .externalReference(request.orderId().toString())
                .notificationUrl(notificationUrl.isBlank() ? null : notificationUrl)
                .payer(PaymentPayerRequest.builder()
                        .email(request.buyerEmail())
                        .identification(identification(card))
                        .build())
                .build();
        try {
            return toPayment(payments.create(body, idempotent(request.orderId().toString())));
        } catch (MPApiException exception) {
            int code = exception.getStatusCode();
            if (code >= 400 && code < 500 && !UNKNOWN_OUTCOME.contains(code)) {
                throw new PaymentRefusedException("Mercado Pago refused the payment (HTTP " + code + ").");
            }
            throw unavailable(exception);
        } catch (MPException exception) {
            throw unavailable(exception);
        }
    }

    @Override
    public Optional<Payment> find(String paymentId) {
        Long id = numericId(paymentId);
        if (id == null) {
            return Optional.empty();
        }
        try {
            return Optional.of(toPayment(payments.get(id)));
        } catch (MPApiException exception) {
            if (exception.getStatusCode() == 404) {
                return Optional.empty();
            }
            throw unavailable(exception);
        } catch (MPException exception) {
            throw unavailable(exception);
        }
    }

    @Override
    public List<Payment> findByOrder(UUID orderId) {
        MPSearchRequest search = MPSearchRequest.builder()
                .filters(Map.of("external_reference", orderId.toString()))
                .limit(10)
                .offset(0)
                .build();
        try {
            return payments.search(search).getResults().stream()
                    .map(MercadoPagoPaymentGateway::toPayment)
                    .toList();
        } catch (MPApiException | MPException exception) {
            throw unavailable(exception);
        }
    }

    @Override
    public void cancel(String paymentId) {
        try {
            payments.cancel(numericId(paymentId), idempotent("cancel-" + paymentId));
        } catch (MPApiException | MPException exception) {
            throw unavailable(exception);
        }
    }

    @Override
    public void refund(String paymentId, long amount) {
        try {
            refunds.refund(numericId(paymentId), idempotent("refund-" + paymentId));
        } catch (MPApiException | MPException exception) {
            // Refunding twice is an error for them; it is done all the same.
            boolean done = find(paymentId).map(payment -> payment.status() == Status.REFUNDED).orElse(false);
            if (!done) {
                throw unavailable(exception);
            }
        }
    }

    static Payment toPayment(com.mercadopago.resources.payment.Payment payment) {
        return new Payment(
                String.valueOf(payment.getId()),
                orderId(payment.getExternalReference()),
                status(payment.getStatus()),
                payment.getStatusDetail(),
                payment.getTransactionAmount().movePointRight(2).setScale(0, RoundingMode.HALF_UP).longValueExact());
    }

    /** Anything not final, including statuses added later, counts as still in process. */
    static Status status(String status) {
        return switch (status) {
            case "approved" -> Status.APPROVED;
            case "rejected" -> Status.REJECTED;
            case "cancelled" -> Status.CANCELLED;
            case "refunded", "charged_back" -> Status.REFUNDED;
            default -> Status.PENDING;
        };
    }

    private static BigDecimal toPesos(long cents) {
        return BigDecimal.valueOf(cents, 2);
    }

    private static IdentificationRequest identification(Card card) {
        if (card.identificationNumber() == null || card.identificationNumber().isBlank()) {
            return null;
        }
        return IdentificationRequest.builder()
                .type(card.identificationType())
                .number(card.identificationNumber())
                .build();
    }

    private static MPRequestOptions idempotent(String key) {
        return MPRequestOptions.builder().customHeaders(Map.of(IDEMPOTENCY_HEADER, key)).build();
    }

    private static UUID orderId(String externalReference) {
        try {
            return externalReference == null ? null : UUID.fromString(externalReference);
        } catch (IllegalArgumentException exception) {
            return null;
        }
    }

    private static Long numericId(String paymentId) {
        return paymentId.matches("\\d{1,18}") ? Long.valueOf(paymentId) : null;
    }

    private static PaymentUnavailableException unavailable(Exception cause) {
        // Their error bodies can carry buyer data, so only the kind of failure is kept.
        String detail = cause instanceof MPApiException api ? "HTTP " + api.getStatusCode() : "no answer";
        return new PaymentUnavailableException("Mercado Pago is not available (" + detail + ").", cause);
    }
}
