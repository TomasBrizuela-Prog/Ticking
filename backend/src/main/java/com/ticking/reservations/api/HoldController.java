package com.ticking.reservations.api;

import com.ticking.auth.api.UserScope;
import com.ticking.reservations.domain.Hold;
import com.ticking.reservations.domain.HoldService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/holds")
@PreAuthorize("hasAuthority('order:create')")
@RequiredArgsConstructor
class HoldController {

    private final HoldService holds;
    private final UserScope scope;

    @PostMapping
    HoldResponse create(@Valid @RequestBody HoldRequest request, Authentication authentication) {
        return HoldResponse.of(holds.create(
                scope.userId(authentication),
                request.eventId(),
                request.performanceId(),
                request.seatIds(),
                request.idempotencyKey()));
    }

    /** Answers 204 when the user holds nothing for the performance. */
    @GetMapping("/active")
    ResponseEntity<HoldResponse> active(
            @RequestParam("performanceId") UUID performanceId, Authentication authentication) {
        return holds.active(scope.userId(authentication), performanceId)
                .map(hold -> ResponseEntity.ok(HoldResponse.of(hold)))
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void release(@PathVariable("id") UUID id, Authentication authentication) {
        holds.release(scope.userId(authentication), id);
    }

    record HoldRequest(
            @NotNull UUID eventId,
            @NotNull UUID performanceId,
            @NotNull List<@NotBlank String> seatIds,
            @NotBlank @Size(max = 80) String idempotencyKey) {}

    /** Times are epoch milliseconds, amounts are cents. */
    record HoldResponse(
            UUID id,
            UUID eventId,
            UUID performanceId,
            List<SeatResponse> seats,
            long total,
            String idempotencyKey,
            long expiresAt,
            boolean inPayment) {

        static HoldResponse of(Hold hold) {
            return new HoldResponse(
                    hold.id(),
                    hold.eventId(),
                    hold.performanceId(),
                    hold.seats().stream()
                            .map(seat -> new SeatResponse(
                                    seat.seatId(), seat.sectorName(), seat.row(), seat.number(), seat.price()))
                            .toList(),
                    hold.total(),
                    hold.idempotencyKey(),
                    hold.expiresAt().toEpochMilli(),
                    hold.inPayment());
        }
    }

    record SeatResponse(String seatId, String sectorName, String row, Integer number, long price) {}
}
