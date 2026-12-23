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
import java.util.function.Function;

/** Payments through Mercado Pago's Payments API, with their official SDK. */
class MercadoPagoPaymentGateway implements PaymentGateway {

    private static final String IDEMPOTENCY_HEADER = "X-Idempotency-Key";
    /** Answers that say nothing about whether the payment exists. */
    private static final Set<Integer> UNKNOWN_OUTCOME = Set.of(408, 409, 423, 429);

    private final PaymentClient payments;
    private final PaymentRefundClient refunds;
    private final Function<UUID, Optional<String>> sellerTokens;
    private final String notificationUrl;

    MercadoPagoPaymentGateway(
            PaymentClient payments,
            PaymentRefundClient refunds,
            Function<UUID, Optional<String>> sellerTokens,
            String notificationUrl) {
        this.payments = payments;
        this.refunds = refunds;
        this.sellerTokens = sellerTokens;
        this.notificationUrl = notificationUrl;
    }

    @Override
    public String provider() {
        return "mercadopago";
    }

    @Override
    public boolean requiresSellerAccount() {
        return true;
    }

    @Override
    public Payment create(NewPayment request) {
        Card card = request.card();
        if (card == null) {
            throw new PaymentRefusedException("A card is required.");
        }
        String token = sellerTokens.apply(request.sellerId())
                .orElseThrow(() -> new PaymentRefusedException("The seller is not connected."));
        PaymentCreateRequest body = PaymentCreateRequest.builder()
                .transactionAmount(toPesos(request.amount()))
                .applicationFee(request.applicationFee() > 0 ? toPesos(request.applicationFee()) : null)
                .token(card.token())
                .paymentMethodId(card.paymentMethodId())
                .issuerId(card.issuerId())
                // A single installment: the price shown is the price paid.
                .installments(1)
                .description(request.description())
                .externalReference(request.orderId().toString())
                .notificationUrl(notificationUrlFor(request.sellerId()))
                .payer(PaymentPayerRequest.builder()
                        .email(request.buyerEmail())
                        .identification(identification(card))
                        .build())
                .build();
        try {
            return toPayment(
                    payments.create(body, options(token, request.orderId().toString())), request.sellerId());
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
    public Optional<Payment> find(UUID sellerId, String paymentId) {
        Long id = numericId(paymentId);
        if (id == null) {
            return Optional.empty();
        }
        try {
            return Optional.of(toPayment(payments.get(id, options(tokenOf(sellerId), null)), sellerId));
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
    public List<Payment> findByOrder(UUID sellerId, UUID orderId) {
        MPSearchRequest search = MPSearchRequest.builder()
                .filters(Map.of("external_reference", orderId.toString()))
                .limit(10)
                .offset(0)
                .build();
        try {
            return payments.search(search, options(tokenOf(sellerId), null)).getResults().stream()
                    .map(payment -> toPayment(payment, sellerId))
                    .toList();
        } catch (MPApiException | MPException exception) {
            throw unavailable(exception);
        }
    }

    @Override
    public void cancel(UUID sellerId, String paymentId) {
        try {
            payments.cancel(numericId(paymentId), options(tokenOf(sellerId), "cancel-" + paymentId));
        } catch (MPApiException | MPException exception) {
            throw unavailable(exception);
        }
    }

    @Override
    public void refund(UUID sellerId, String paymentId, long amount) {
        try {
            // Omitting the amount refunds everything, and the fee goes back in the same proportion.
            refunds.refund(numericId(paymentId), options(tokenOf(sellerId), "refund-" + paymentId));
        } catch (MPApiException | MPException exception) {
            // Refunding twice is an error for them; it is done all the same.
            boolean done = find(sellerId, paymentId).map(payment -> payment.status() == Status.REFUNDED).orElse(false);
            if (!done) {
                throw unavailable(exception);
            }
        }
    }

    static Payment toPayment(com.mercadopago.resources.payment.Payment payment, UUID sellerId) {
        BigDecimal paid = payment.getTransactionAmount();
        // Without an amount nothing can be checked against the order, so it counts as not decided yet.
        Status status = paid == null ? Status.PENDING : status(payment.getStatus());
        long refunded = cents(payment.getTransactionAmountRefunded());
        if (status == Status.APPROVED && refunded > 0) {
            // They keep a partly refunded payment as approved.
            status = Status.PARTIALLY_REFUNDED;
        }
        return new Payment(
                String.valueOf(payment.getId()),
                orderId(payment.getExternalReference()),
                status,
                payment.getStatusDetail(),
                cents(paid),
                sellerId,
                refunded);
    }

    private static long cents(BigDecimal pesos) {
        return pesos == null ? 0 : pesos.movePointRight(2).setScale(0, RoundingMode.HALF_UP).longValueExact();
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

    private String tokenOf(UUID sellerId) {
        return sellerTokens.apply(sellerId)
                .orElseThrow(() -> new PaymentUnavailableException("The seller is not connected.", null));
    }

    /** The notification says whose payment it is, so it can be read with that account. */
    private String notificationUrlFor(UUID sellerId) {
        if (notificationUrl.isBlank()) {
            return null;
        }
        return notificationUrl + (notificationUrl.contains("?") ? "&" : "?") + "seller=" + sellerId;
    }

    private static MPRequestOptions options(String accessToken, String idempotencyKey) {
        return MPRequestOptions.builder()
                .accessToken(accessToken)
                .customHeaders(
                        idempotencyKey == null ? Map.of() : Map.of(IDEMPOTENCY_HEADER, idempotencyKey))
                .build();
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
