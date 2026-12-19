package com.ticking.catalog.api;

import java.time.Instant;
import java.util.UUID;

/**
 * What happens to a performance after it went on sale. Published inside the transaction that does
 * it, so what other modules write because of it succeeds or fails together with it.
 */
public final class EventChanges {

    private EventChanges() {}

    public record PerformanceCancelled(UUID eventId, UUID performanceId, UUID actorId) {}

    public record PerformanceRescheduled(
            UUID eventId, UUID performanceId, Instant previousStart, Instant newStart, UUID actorId) {}
}
