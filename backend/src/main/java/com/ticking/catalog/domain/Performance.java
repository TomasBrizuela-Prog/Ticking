package com.ticking.catalog.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.time.Instant;
import java.util.UUID;

/** One date and time of an event. Each one has its own seats to sell. */
@Embeddable
public record Performance(
        UUID id, @Column(name = "starts_at") Instant startsAt, @Column(name = "cancelled_at") Instant cancelledAt) {

    public Performance(UUID id, Instant startsAt) {
        this(id, startsAt, null);
    }

    public boolean isCancelled() {
        return cancelledAt != null;
    }
}
