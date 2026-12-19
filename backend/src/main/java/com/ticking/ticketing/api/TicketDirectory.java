package com.ticking.ticketing.api;

import com.ticking.ticketing.domain.TicketCodes;
import com.ticking.ticketing.domain.TicketStore;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** What other modules may ask about tickets. */
@Component
@RequiredArgsConstructor
public class TicketDirectory {

    private final TicketStore tickets;
    private final TicketCodes codes;

    /**
     * The tickets of an order that still let someone in, with the content of their QR. A ticket
     * transferred to somebody else is theirs: it only goes to their address.
     */
    public List<IssuedTicket> validTicketsOf(UUID orderId, String recipient) {
        return tickets.findValidByOrder(orderId).stream()
                .filter(ticket -> ticket.transferredFrom() == null || ticket.buyerEmail().equalsIgnoreCase(recipient))
                .map(ticket -> new IssuedTicket(
                        ticket.sectorName(), ticket.row(), ticket.number(), ticket.gate(), codes.codeFor(ticket.id())))
                .toList();
    }

    /** Row and number are null for standing places. */
    public record IssuedTicket(String sectorName, String row, Integer number, String gate, String code) {}
}
