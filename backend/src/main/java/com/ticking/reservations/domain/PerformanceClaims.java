package com.ticking.reservations.domain;

import com.ticking.catalog.api.PerformanceSales;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** Lets the catalog know which performances it can no longer move or remove. */
@Component
@RequiredArgsConstructor
class PerformanceClaims implements PerformanceSales {

    private final HoldStore holds;

    @Override
    public boolean hasSeatsTaken(UUID performanceId) {
        return !holds.takenSeatIds(performanceId, null).isEmpty();
    }
}
