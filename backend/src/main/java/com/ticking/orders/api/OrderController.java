package com.ticking.orders.api;

import com.ticking.auth.api.UserScope;
import com.ticking.orders.domain.Order;
import com.ticking.orders.domain.OrderService;
import com.ticking.orders.domain.PaymentCheckout;
import com.ticking.orders.domain.RefundQueue;
import com.ticking.payments.api.SellerDirectory;
import com.ticking.queue.api.QueueGate;
import com.ticking.shared.api.RateLimited;
import com.ticking.payments.api.PaymentGateway;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/orders")
@PreAuthorize("hasAuthority('order:create')")
@RequiredArgsConstructor
class OrderController {

    private final OrderService orders;
    private final PaymentCheckout checkout;
    private final RefundQueue refunds;
    private final SellerDirectory sellers;
    private final UserScope scope;

    @PostMapping
    @RateLimited("order")
    OrderResponse create(
            @Valid @RequestBody OrderRequest request,
            @RequestHeader(name = QueueGate.HEADER, required = false) String admission,
            Authentication authentication) {
        return response(orders.create(scope.userId(authentication), request.holdId(), admission));
    }

    @GetMapping("/mine")
    List<OrderResponse> mine(Authentication authentication) {
        return orders.paidBy(scope.userId(authentication)).stream()
                .map(this::response)
                .toList();
    }

    @GetMapping("/{id}")
    OrderResponse get(@PathVariable("id") UUID id, Authentication authentication) {
        return response(orders.get(scope.userId(authentication), id));
    }

    @PostMapping("/{id}/payment")
    @RateLimited("payment")
    OrderResponse pay(
            @PathVariable("id") UUID id,
            @Valid @RequestBody PaymentRequest request,
            @RequestHeader(name = QueueGate.HEADER, required = false) String admission,
            Authentication authentication) {
        return response(checkout.pay(scope.userId(authentication), id, request.toRequest(), admission));
    }

    /** Asks the provider how a payment in process is going. */
    @PostMapping("/{id}/verification")
    @RateLimited("order-check")
    OrderResponse verify(@PathVariable("id") UUID id, Authentication authentication) {
        return response(checkout.verify(scope.userId(authentication), id));
    }

    /** Money back for a performance that changed its date, within the window. */
    @PostMapping("/{id}/refund-request")
    @RateLimited("refund-request")
    OrderResponse requestRefund(@PathVariable("id") UUID id, Authentication authentication) {
        UUID userId = scope.userId(authentication);
        orders.requestRefund(userId, id);
        // Done right away when it can be; the queue retries otherwise.
        refunds.process(id);
        return response(orders.get(userId, id));
    }

    private OrderResponse response(Order order) {
        return OrderResponse.of(order, sellers.publicKey(order.organizationId()).orElse(null));
    }

    @PostMapping("/{id}/resend")
    @RateLimited("order-resend")
    @ResponseStatus(HttpStatus.ACCEPTED)
    void resend(
            @PathVariable("id") UUID id,
            @Valid @RequestBody ResendRequest request,
            Authentication authentication) {
        orders.resend(scope.userId(authentication), id, request.idempotencyKey());
    }

    record OrderRequest(@NotNull UUID holdId) {}

    /** The card comes from the provider's form; the simulated gateway takes an outcome instead. */
    record PaymentRequest(
            // Optional: the e-mail of the account is used, and another address is refused.
            @Email @Size(max = 254) String buyerEmail,
            @Valid CardRequest card,
            @Pattern(regexp = "approved|rejected|pending") String simulatedOutcome) {

        PaymentCheckout.Request toRequest() {
            PaymentGateway.Card paidWith = card == null
                    ? null
                    : new PaymentGateway.Card(
                            card.token(),
                            card.paymentMethodId(),
                            card.issuerId(),
                            card.identificationType(),
                            card.identificationNumber());
            return new PaymentCheckout.Request(buyerEmail, paidWith, simulatedOutcome);
        }
    }

    record CardRequest(
            @NotBlank @Size(max = 200) String token,
            @NotBlank @Size(max = 40) String paymentMethodId,
            @Size(max = 40) String issuerId,
            @Size(max = 20) String identificationType,
            @Size(max = 40) String identificationNumber) {}

    /**
     * `expiresAt` is in epoch milliseconds, amounts are cents, except `amount`: the total in
     * pesos, as the payment form takes it.
     */
    record OrderResponse(
            UUID id,
            UUID holdId,
            UUID eventId,
            UUID performanceId,
            String eventName,
            String venue,
            Instant startsAt,
            List<SeatResponse> seats,
            List<Order.StandingPlaces> standing,
            long total,
            long serviceFee,
            BigDecimal amount,
            String status,
            String paymentDetail,
            long expiresAt,
            // Set while the buyer may ask for the money back.
            Instant refundableUntil,
            // The seller's key the card form is drawn with; null when payments are simulated.
            String paymentPublicKey) {

        static OrderResponse of(Order order, String publicKey) {
            boolean refundable = order.status() == Order.Status.PAID
                    && order.refundUntil() != null
                    && order.refundUntil().isAfter(Instant.now());
            return new OrderResponse(
                    order.id(),
                    order.holdId(),
                    order.eventId(),
                    order.performanceId(),
                    order.eventName(),
                    order.venueLabel(),
                    order.startsAt(),
                    order.numberedLines().stream()
                            .map(line -> new SeatResponse(
                                    line.seatId(), line.sectorName(), line.row(), line.number(), line.price()))
                            .toList(),
                    order.standingPlaces(),
                    order.total(),
                    order.serviceFee(),
                    BigDecimal.valueOf(order.total(), 2),
                    order.status().name().toLowerCase(Locale.ROOT),
                    order.payment().detail(),
                    order.expiresAt().toEpochMilli(),
                    refundable ? order.refundUntil() : null,
                    publicKey);
        }
    }

    record SeatResponse(String seatId, String sectorName, String row, Integer number, long price) {}
}
