package com.ticking.ticketing.api;

import com.ticking.auth.api.UserScope;
import com.ticking.ticketing.domain.Ticket;
import com.ticking.ticketing.domain.TicketCodes;
import com.ticking.ticketing.domain.TicketStore;
import com.ticking.ticketing.domain.TransferStore;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** The door of an event: each ticket lets one person in, once. */
@RestController
@RequiredArgsConstructor
class DoorController {

    private static final DateTimeFormatter PERFORMANCE_DAY = DateTimeFormatter
            .ofPattern("d/MM, HH:mm 'h'")
            .withZone(ZoneId.of("America/Argentina/Cordoba"));

    private final TicketStore tickets;
    private final TicketCodes codes;
    private final TransferStore transfers;
    private final UserScope scope;

    @PostMapping("/api/staff/events/{eventId}/validations")
    @PreAuthorize("hasAuthority('ticket:validate') and @ownership.canValidateEvent(authentication, #eventId)")
    ValidationResponse validate(
            @PathVariable("eventId") UUID eventId,
            @Valid @RequestBody ValidationRequest request,
            Authentication authentication) {
        Optional<Ticket> found = codes.read(request.code()).flatMap(tickets::find);
        if (found.isEmpty()) {
            return new ValidationResponse("invalid", null);
        }
        Ticket ticket = found.get();
        if (!ticket.eventId().equals(eventId)) {
            return new ValidationResponse("wrongEvent", "Es para " + ticket.eventName());
        }
        if (ticket.cancelled()) {
            return new ValidationResponse("invalid", "La función se canceló");
        }
        if (ticket.voided()) {
            boolean transferred = transfers.completedOf(ticket.id()).isPresent();
            return new ValidationResponse(
                    "invalid", transferred ? "Se transfirió: este código ya no vale" : "Se reembolsó");
        }
        // The door can be opened for one performance: tickets for another one stay outside.
        if (request.performanceId() != null && !ticket.performanceId().equals(request.performanceId())) {
            return new ValidationResponse(
                    "wrongEvent", "Es para la función del " + PERFORMANCE_DAY.format(ticket.startsAt()));
        }
        boolean entered = tickets.use(ticket.id(), scope.userId(authentication));
        return new ValidationResponse(entered ? "valid" : "used", describeSeat(ticket));
    }

    /** Shown to the staff, so it is written in the language of the interface. */
    private static String describeSeat(Ticket ticket) {
        return ticket.row() == null
                ? ticket.sectorName() + ", entrada general"
                : ticket.sectorName() + ", fila " + ticket.row() + ", asiento " + ticket.number();
    }

    record ValidationRequest(@NotBlank @Size(max = 200) String code, UUID performanceId) {}

    record ValidationResponse(String outcome, String detail) {}
}
