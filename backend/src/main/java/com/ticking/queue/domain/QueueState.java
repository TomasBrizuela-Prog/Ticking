package com.ticking.queue.domain;

import java.time.Instant;

/** What one user sees of a queue. Only the fields of the status are set. */
public record QueueState(
        Status status,
        Instant opensAt,
        Long position,
        Long peopleAhead,
        Long estimatedSeconds,
        String token,
        Instant expiresAt,
        long graceSeconds) {

    public enum Status {
        /** The performance has no queue: go and buy. */
        OPEN,
        /** Joined before the sale opened; the draw decides the order. */
        WAITING_ROOM,
        WAITING,
        ADMITTED,
        SOLD_OUT,
        /** Not on sale: cancelled, already started or not published. */
        CLOSED,
        /** Never joined, or lost the place or the turn. */
        NOT_JOINED
    }
}
