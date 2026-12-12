package com.ticking.orders.api;

import com.ticking.auth.api.UserScope;
import com.ticking.orders.domain.Order;
import com.ticking.orders.domain.OrderService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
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
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/orders")
@PreAuthorize("hasAuthority('order:create')")
@RequiredArgsConstructor
class OrderController {

    private final OrderService orders;
    private final UserScope scope;

    @PostMapping
    OrderResponse create(@Valid @RequestBody OrderRequest request, Authentication authentication) {
        return OrderResponse.of(orders.create(scope.userId(authentication), request.holdId()));
    }

    @GetMapping("/mine")
    List<OrderResponse> mine(Authentication authentication) {
        return orders.paidBy(scope.userId(authentication)).stream()
                .map(OrderResponse::of)
                .toList();
    }

    @GetMapping("/{id}")
    OrderResponse get(@PathVariable("id") UUID id, Authentication authentication) {
        return OrderResponse.of(orders.get(scope.userId(authentication), id));
    }

    @PostMapping("/{id}/payment")
    OrderResponse pay(
            @PathVariable("id") UUID id,
            @Valid @RequestBody PaymentRequest request,
            Authentication authentication) {
        return OrderResponse.of(orders.pay(
                scope.userId(authentication), id, request.buyerEmail(), request.simulateRejection()));
    }

    @PostMapping("/{id}/resend")
    @ResponseStatus(HttpStatus.ACCEPTED)
    void resend(
            @PathVariable("id") UUID id,
            @Valid @RequestBody ResendRequest request,
            Authentication authentication) {
        orders.resend(scope.userId(authentication), id, request.idempotencyKey());
    }

    record OrderRequest(@NotNull UUID holdId) {}

    record PaymentRequest(@NotBlank @Email @Size(max = 254) String buyerEmail, boolean simulateRejection) {}

    /** {@code expiresAt} is in epoch milliseconds, amounts are cents. */
    record OrderResponse(
            UUID id,
            UUID holdId,
            UUID eventId,
            UUID performanceId,
            String eventName,
            String venue,
            Instant startsAt,
            List<SeatResponse> seats,
            long total,
            long serviceFee,
            String status,
            long expiresAt) {

        static OrderResponse of(Order order) {
            return new OrderResponse(
                    order.id(),
                    order.holdId(),
                    order.eventId(),
                    order.performanceId(),
                    order.eventName(),
                    order.venueLabel(),
                    order.startsAt(),
                    order.lines().stream()
                            .map(line -> new SeatResponse(
                                    line.seatId(), line.sectorName(), line.row(), line.number(), line.price()))
                            .toList(),
                    order.total(),
                    order.serviceFee(),
                    order.status().name().toLowerCase(Locale.ROOT),
                    order.expiresAt().toEpochMilli());
        }
    }

    record SeatResponse(String seatId, String sectorName, String row, Integer number, long price) {}
}
