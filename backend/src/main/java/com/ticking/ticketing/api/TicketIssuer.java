package com.ticking.ticketing.api;

import com.ticking.shared.api.ApiException;
import com.ticking.ticketing.domain.Ticket;
import com.ticking.ticketing.domain.TicketStore;
import com.ticking.ticketing.domain.TransferStore;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Creates the tickets of a paid order, inside the transaction that marks it as paid. */
@Component
@RequiredArgsConstructor
public class TicketIssuer {

    private final TicketStore tickets;
    private final TransferStore transfers;

    @Transactional(propagation = Propagation.MANDATORY)
    public void issue(PaidOrder order) {
        order.seats().forEach(seat -> tickets.insert(new Ticket(
                UUID.randomUUID(),
                order.orderId(),
                order.userId(),
                order.eventId(),
                order.performanceId(),
                seat.seatId(),
                seat.sectorName(),
                seat.row(),
                seat.number(),
                seat.gate(),
                seat.price(),
                order.buyerEmail(),
                order.eventName(),
                order.venueLabel(),
                order.startsAt(),
                null,
                false,
                false,
                null)));
    }

    /** Voids the tickets of a refunded order. Fails if someone already got in with one of them. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void voidTickets(UUID orderId) {
        if (tickets.anyUsed(orderId)) {
            throw new ApiException(HttpStatus.CONFLICT, "A ticket of this order was already used.");
        }
        tickets.voidOrder(orderId);
    }

    /** The money already went back: the tickets stop being valid even if one was used. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void voidReturnedTickets(UUID orderId) {
        tickets.voidOrder(orderId);
    }

    /** Whether the buyer still has every ticket of the order, so they may ask for a refund. */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean allStillWith(UUID orderId, UUID userId) {
        return tickets.allStillWith(orderId, userId) && !transfers.anyPendingOfOrder(orderId);
    }

    public record PaidOrder(
            UUID orderId,
            UUID userId,
            UUID eventId,
            UUID performanceId,
            String buyerEmail,
            String eventName,
            String venueLabel,
            Instant startsAt,
            List<Seat> seats) {}

    public record Seat(String seatId, String sectorName, String row, Integer number, String gate, long price) {}
}
