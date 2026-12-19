package com.ticking.ticketing.domain;

import com.ticking.catalog.api.EventChanges;
import com.ticking.ticketing.api.TicketEvents;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/** A cancelled performance lets nobody in; a rescheduled one keeps its tickets with the new date. */
@Component
@RequiredArgsConstructor
class EventChangeTickets {

    private final TicketStore tickets;
    private final TransferStore transfers;
    private final ApplicationEventPublisher published;

    @EventListener
    void on(EventChanges.PerformanceCancelled event) {
        tickets.transferredHolders(event.performanceId())
                .forEach(holder -> published.publishEvent(new TicketEvents.HolderCancelled(holder)));
        transfers.cancelPerformance(event.performanceId());
        tickets.cancelPerformance(event.performanceId());
    }

    @EventListener
    void on(EventChanges.PerformanceRescheduled event) {
        tickets.reschedule(event.performanceId(), event.newStart());
        tickets.transferredHolders(event.performanceId())
                .forEach(holder -> published.publishEvent(
                        new TicketEvents.HolderRescheduled(holder, event.previousStart())));
    }
}
