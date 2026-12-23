package com.ticking.payments.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.mercadopago.client.payment.PaymentClient;
import com.mercadopago.client.payment.PaymentCreateRequest;
import com.mercadopago.client.payment.PaymentRefundClient;
import com.mercadopago.core.MPRequestOptions;
import com.mercadopago.exceptions.MPApiException;
import com.mercadopago.exceptions.MPException;
import com.mercadopago.net.MPResponse;
import com.mercadopago.resources.payment.Payment;
import com.ticking.payments.api.PaymentGateway;
import com.ticking.payments.api.PaymentRefusedException;
import com.ticking.payments.api.PaymentUnavailableException;
import java.math.BigDecimal;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class MercadoPagoPaymentGatewayTest {

    private final PaymentClient payments = mock(PaymentClient.class);
    private final PaymentRefundClient refunds = mock(PaymentRefundClient.class);
    private final UUID sellerId = UUID.randomUUID();
    private final MercadoPagoPaymentGateway gateway = new MercadoPagoPaymentGateway(
            payments,
            refunds,
            seller -> seller.equals(sellerId) ? Optional.of("seller-token") : Optional.empty(),
            "https://ticking.example/api/payments/webhooks/mercadopago");
    private final UUID orderId = UUID.randomUUID();

    @Test
    void chargesTheSellerWithTheServiceFeeAndTheOrderAsIdempotencyKey() throws Exception {
        Payment created = payment("approved");
        when(payments.create(any(PaymentCreateRequest.class), any(MPRequestOptions.class)))
                .thenReturn(created);

        PaymentGateway.Payment result = gateway.create(request());

        ArgumentCaptor<PaymentCreateRequest> body = ArgumentCaptor.forClass(PaymentCreateRequest.class);
        ArgumentCaptor<MPRequestOptions> options = ArgumentCaptor.forClass(MPRequestOptions.class);
        verify(payments).create(body.capture(), options.capture());
        assertThat(body.getValue().getTransactionAmount()).isEqualByComparingTo("11000.00");
        assertThat(body.getValue().getInstallments()).isEqualTo(1);
        assertThat(body.getValue().getExternalReference()).isEqualTo(orderId.toString());
        assertThat(body.getValue().getApplicationFee()).isEqualByComparingTo("1000.00");
        assertThat(body.getValue().getNotificationUrl()).endsWith("?seller=" + sellerId);
        assertThat(options.getValue().getAccessToken()).isEqualTo("seller-token");
        assertThat(options.getValue().getCustomHeaders()).containsEntry("X-Idempotency-Key", orderId.toString());
        assertThat(result.amount()).isEqualTo(1_100_000);
        assertThat(result.orderId()).isEqualTo(orderId);
        assertThat(result.status()).isEqualTo(PaymentGateway.Status.APPROVED);
    }

    @Test
    void readsEveryStatusAndTreatsUnknownOnesAsInProcess() {
        Map.of(
                        "approved", PaymentGateway.Status.APPROVED,
                        "rejected", PaymentGateway.Status.REJECTED,
                        "cancelled", PaymentGateway.Status.CANCELLED,
                        "refunded", PaymentGateway.Status.REFUNDED,
                        "charged_back", PaymentGateway.Status.REFUNDED,
                        "in_process", PaymentGateway.Status.PENDING,
                        "authorized", PaymentGateway.Status.PENDING,
                        "something_new", PaymentGateway.Status.PENDING)
                .forEach((theirs, ours) -> assertThat(MercadoPagoPaymentGateway.status(theirs)).isEqualTo(ours));
    }

    @Test
    void aBadRequestIsRefusedButAServerErrorIsUnknown() throws Exception {
        when(payments.create(any(PaymentCreateRequest.class), any(MPRequestOptions.class)))
                .thenThrow(answer(400))
                .thenThrow(answer(500))
                .thenThrow(new MPException("timeout"));

        assertThatThrownBy(() -> gateway.create(request())).isInstanceOf(PaymentRefusedException.class);
        assertThatThrownBy(() -> gateway.create(request())).isInstanceOf(PaymentUnavailableException.class);
        assertThatThrownBy(() -> gateway.create(request())).isInstanceOf(PaymentUnavailableException.class);
    }

    @Test
    void refundingARefundedPaymentIsNotAnError() throws Exception {
        MPApiException alreadyRefunded = answer(400);
        Payment refunded = payment("refunded");
        when(refunds.refund(anyLong(), any(MPRequestOptions.class))).thenThrow(alreadyRefunded);
        when(payments.get(eq(42L), any(MPRequestOptions.class))).thenReturn(refunded);

        gateway.refund(sellerId, "42", 1_100_000);

        ArgumentCaptor<MPRequestOptions> options = ArgumentCaptor.forClass(MPRequestOptions.class);
        verify(refunds).refund(eq(42L), options.capture());
        assertThat(options.getValue().getAccessToken()).isEqualTo("seller-token");
        verify(payments).get(eq(42L), any(MPRequestOptions.class));
    }

    @Test
    void aSellerWithoutAConnectionCannotBeCharged() {
        PaymentGateway.NewPayment unknown = new PaymentGateway.NewPayment(
                orderId, UUID.randomUUID(), 1_100_000, 100_000, "buyer@example.com", "Tickets",
                new PaymentGateway.Card("token", "visa", "1", "DNI", "12345678"), null);

        assertThatThrownBy(() -> gateway.create(unknown)).isInstanceOf(PaymentRefusedException.class);
        assertThatThrownBy(() -> gateway.find(UUID.randomUUID(), "42"))
                .isInstanceOf(PaymentUnavailableException.class);
        verifyNoInteractions(payments);
    }

    private PaymentGateway.NewPayment request() {
        return new PaymentGateway.NewPayment(
                orderId,
                sellerId,
                1_100_000,
                100_000,
                "buyer@example.com",
                "Tickets",
                new PaymentGateway.Card("token", "visa", "1", "DNI", "12345678"),
                null);
    }

    @Test
    void aPartlyRefundedPaymentIsNotReportedAsPlainApproved() {
        Payment theirs = payment("approved");
        when(theirs.getTransactionAmountRefunded()).thenReturn(new BigDecimal("3000.50"));

        PaymentGateway.Payment result = MercadoPagoPaymentGateway.toPayment(theirs, sellerId);

        assertThat(result.status()).isEqualTo(PaymentGateway.Status.PARTIALLY_REFUNDED);
        assertThat(result.refundedAmount()).isEqualTo(300_050);
        assertThat(result.amount()).isEqualTo(1_100_000);
    }

    @Test
    void aPaymentWithoutAmountIsNotDecidedYetInsteadOfFailing() {
        Payment theirs = payment("approved");
        when(theirs.getTransactionAmount()).thenReturn(null);

        PaymentGateway.Payment result = MercadoPagoPaymentGateway.toPayment(theirs, sellerId);

        assertThat(result.status()).isEqualTo(PaymentGateway.Status.PENDING);
        assertThat(result.amount()).isZero();
    }

    private Payment payment(String status) {
        Payment payment = mock(Payment.class);
        when(payment.getId()).thenReturn(42L);
        when(payment.getExternalReference()).thenReturn(orderId.toString());
        when(payment.getStatus()).thenReturn(status);
        when(payment.getTransactionAmount()).thenReturn(new BigDecimal("11000"));
        return payment;
    }

    private static MPApiException answer(int status) {
        return new MPApiException("error", new MPResponse(status, Map.of(), "{}"));
    }
}
