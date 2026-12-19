package com.ticking.queue.domain;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/** How the queue of one performance behaves. A null opening time means it is already open. */
public record QueueSettings(
        UUID performanceId,
        UUID eventId,
        boolean enabled,
        Instant opensAt,
        int admissionBatch,
        int admissionIntervalSeconds,
        int maxActive,
        int admissionTtlSeconds) {

    public static final Duration DEFAULT_ADMISSION_TTL = Duration.ofMinutes(15);

    /** What a performance that was never configured looks like. */
    public static QueueSettings disabled(UUID eventId, UUID performanceId) {
        return new QueueSettings(
                performanceId, eventId, false, null, 100, 10, 500, (int) DEFAULT_ADMISSION_TTL.toSeconds());
    }

    public boolean isOpenAt(Instant moment) {
        return opensAt == null || !moment.isBefore(opensAt);
    }

    /** How long somebody at that place in the line should expect to wait once it is open. */
    public long estimatedSeconds(long position) {
        long perInterval = Math.min(admissionBatch, maxActive);
        return (position + perInterval - 1) / perInterval * admissionIntervalSeconds;
    }
}
