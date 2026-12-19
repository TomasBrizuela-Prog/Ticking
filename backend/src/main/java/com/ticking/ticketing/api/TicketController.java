package com.ticking.ticketing.api;

import com.ticking.auth.api.UserScope;
import com.ticking.shared.api.RateLimited;
import com.ticking.ticketing.domain.Ticket;
import com.ticking.ticketing.domain.TicketCodes;
import com.ticking.ticketing.domain.TicketStore;
import com.ticking.ticketing.domain.TicketTransfers;
import com.ticking.ticketing.domain.TransferStore;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Locale;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
class TicketController {

    private final TicketStore tickets;
    private final TicketCodes codes;
    private final TicketTransfers transfers;
    private final TransferStore pendingTransfers;
    private final UserScope scope;

    @GetMapping("/api/tickets/mine")
    @PreAuthorize("hasAuthority('ticket:read:own')")
    List<TicketResponse> mine(Authentication authentication) {
        UUID userId = scope.userId(authentication);
        // Whatever was waiting for this account shows up as soon as they look.
        transfers.claimFor(userId);
        Map<UUID, String> pending = pendingTransfers.pendingFrom(userId);
        return tickets.findByUser(userId).stream()
                .map(ticket -> TicketResponse.of(ticket, codes.codeFor(ticket.id()), pending.get(ticket.id())))
                .toList();
    }

    @PostMapping("/api/tickets/{id}/transfer")
    @PreAuthorize("hasAuthority('ticket:read:own')")
    @RateLimited("transfer")
    TransferResponse transfer(
            @PathVariable("id") UUID id,
            @Valid @RequestBody TransferRequest request,
            Authentication authentication) {
        TicketTransfers.Outcome outcome = transfers.transfer(scope.userId(authentication), id, request.email());
        return new TransferResponse(outcome.name().toLowerCase(Locale.ROOT));
    }

    @DeleteMapping("/api/tickets/{id}/transfer")
    @PreAuthorize("hasAuthority('ticket:read:own')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void cancelTransfer(@PathVariable("id") UUID id, Authentication authentication) {
        transfers.cancel(scope.userId(authentication), id);
    }

    record TransferRequest(@NotBlank @Email @Size(max = 254) String email) {}

    record TransferResponse(String status) {}

    record TicketResponse(
            UUID id,
            UUID orderId,
            UUID eventId,
            UUID performanceId,
            String eventName,
            String venue,
            Instant startsAt,
            String seatId,
            String sectorName,
            String row,
            Integer number,
            String gate,
            long price,
            String buyerEmail,
            String token,
            boolean used,
            boolean cancelled,
            String pendingTransferTo) {

        static TicketResponse of(Ticket ticket, String token, String pendingTransferTo) {
            return new TicketResponse(
                    ticket.id(),
                    ticket.orderId(),
                    ticket.eventId(),
                    ticket.performanceId(),
                    ticket.eventName(),
                    ticket.venueLabel(),
                    ticket.startsAt(),
                    // The id of a standing place only tells places apart inside the backend.
                    ticket.row() == null ? null : ticket.seatId(),
                    ticket.sectorName(),
                    ticket.row(),
                    ticket.number(),
                    ticket.gate(),
                    ticket.price(),
                    ticket.buyerEmail(),
                    token,
                    ticket.usedAt() != null,
                    ticket.cancelled(),
                    pendingTransferTo);
        }
    }
}
