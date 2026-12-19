package com.ticking.catalog.domain;

import com.ticking.catalog.api.EventChanges;
import com.ticking.shared.api.ApiException;
import com.ticking.shared.api.AuditLog;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Cancelling and rescheduling what is already announced. */
@Service
@RequiredArgsConstructor
public class EventOperations {

    private final EventRepository events;
    private final ApplicationEventPublisher published;
    private final AuditLog audit;

    /** Cancelling again changes nothing. */
    @Transactional
    public void cancelEvent(UUID eventId, UUID actorId) {
        Event event = lock(eventId);
        List<Performance> pending = event.sortedPerformances().stream()
                .filter(performance -> !performance.isCancelled() && performance.startsAt().isAfter(Instant.now()))
                .toList();
        if (event.getCancelledAt() != null) {
            return;
        }
        if (pending.isEmpty()) {
            throw new ApiException(HttpStatus.CONFLICT, "There is no upcoming performance to cancel.");
        }
        pending.forEach(performance -> cancel(event, performance, actorId));
        event.markCancelled();
        audit.record(new AuditLog.Entry(
                actorId, AuditLog.Action.EVENT_CANCELLED, "event", eventId, event.getName()));
    }

    /** The event is cancelled once none of its upcoming performances is left. */
    @Transactional
    public void cancelPerformance(UUID eventId, UUID performanceId, UUID actorId) {
        Event event = lock(eventId);
        Performance performance = find(event, performanceId);
        if (performance.isCancelled()) {
            return;
        }
        requireUpcoming(performance);
        cancel(event, performance, actorId);
        boolean nothingLeft = event.getPerformances().stream()
                .noneMatch(other -> !other.isCancelled() && other.startsAt().isAfter(Instant.now()));
        if (nothingLeft) {
            event.markCancelled();
        }
        audit.record(new AuditLog.Entry(
                actorId,
                AuditLog.Action.PERFORMANCE_CANCELLED,
                "performance",
                performanceId,
                event.getName() + ", " + performance.startsAt()));
    }

    /** The performance keeps its id, so its seats and tickets stay. */
    @Transactional
    public void reschedule(UUID eventId, UUID performanceId, Instant newStart, UUID actorId) {
        Event event = lock(eventId);
        Performance performance = find(event, performanceId);
        if (performance.isCancelled()) {
            throw new ApiException(HttpStatus.CONFLICT, "A cancelled performance cannot be rescheduled.");
        }
        requireUpcoming(performance);
        if (performance.startsAt().equals(newStart)) {
            return;
        }
        if (!newStart.isAfter(Instant.now())) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "The new date must be in the future.");
        }
        if (event.getPerformances().stream().anyMatch(other -> other.startsAt().equals(newStart))) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "There is already a performance at that time.");
        }
        Instant previousStart = performance.startsAt();
        event.reschedule(performance, newStart);
        published.publishEvent(new EventChanges.PerformanceRescheduled(
                eventId, performanceId, previousStart, newStart, actorId));
        audit.record(new AuditLog.Entry(
                actorId,
                AuditLog.Action.PERFORMANCE_RESCHEDULED,
                "performance",
                performanceId,
                event.getName() + ", " + previousStart + " -> " + newStart));
    }

    private void cancel(Event event, Performance performance, UUID actorId) {
        event.cancel(performance);
        published.publishEvent(new EventChanges.PerformanceCancelled(event.getId(), performance.id(), actorId));
    }

    /** One change of an event at a time, so two of them cannot undo each other. */
    private Event lock(UUID eventId) {
        return events.findForUpdate(eventId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "There is no event with that id."));
    }

    private static Performance find(Event event, UUID performanceId) {
        return event.getPerformances().stream()
                .filter(performance -> performance.id().equals(performanceId))
                .findFirst()
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND, "This event has no performance with that id."));
    }

    private static void requireUpcoming(Performance performance) {
        if (!performance.startsAt().isAfter(Instant.now())) {
            throw new ApiException(HttpStatus.CONFLICT, "That performance has already started.");
        }
    }
}
