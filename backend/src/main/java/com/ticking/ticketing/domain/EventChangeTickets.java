package com.ticking.ticketing.domain;

import com.ticking.catalog.api.EventChanges;
import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/** A cancelled performance lets nobody in; a rescheduled one keeps its tickets with the new date. */
@Component
@RequiredArgsConstructor
class EventChangeTickets {

    private final TicketStore tickets;
    private final TransferStore transfers;

    @EventListener
    void on(EventChanges.PerformanceCancelled event) {
        transfers.cancelPerformance(event.performanceId());
        tickets.cancelPerformance(event.performanceId());
    }

    @EventListener
    void on(EventChanges.PerformanceRescheduled event) {
        tickets.reschedule(event.performanceId(), event.newStart());
    }
}
