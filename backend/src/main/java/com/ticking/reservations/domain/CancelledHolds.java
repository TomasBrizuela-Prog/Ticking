package com.ticking.reservations.domain;

import com.ticking.catalog.api.EventChanges;
import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/** Holds of a cancelled performance end at once. One being paid is left to its payment. */
@Component
@RequiredArgsConstructor
class CancelledHolds {

    private final HoldStore holds;

    @EventListener
    void on(EventChanges.PerformanceCancelled event) {
        holds.releaseUnpaid(event.performanceId());
    }
}
