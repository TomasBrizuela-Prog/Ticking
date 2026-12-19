package com.ticking.ticketing.api;

import com.ticking.auth.api.UserScope;
import com.ticking.ticketing.domain.Ticket;
import com.ticking.ticketing.domain.TicketCodes;
import com.ticking.ticketing.domain.TicketStore;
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
    private final UserScope scope;

    @GetMapping("/api/tickets/mine")
    @PreAuthorize("hasAuthority('ticket:read:own')")
    List<TicketResponse> mine(Authentication authentication) {
        return tickets.findByUser(scope.userId(authentication)).stream()
                .map(ticket -> TicketResponse.of(ticket, codes.codeFor(ticket.id())))
                .toList();
    }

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
            boolean used) {

        static TicketResponse of(Ticket ticket, String token) {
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
                    ticket.usedAt() != null);
        }
    }
}
