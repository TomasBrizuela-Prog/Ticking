package com.ticking.reservations.domain;

import com.ticking.catalog.api.PerformanceSales;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** Lets the catalog know what it can no longer move, remove or reprice. */
@Component
@RequiredArgsConstructor
class PerformanceClaims implements PerformanceSales {

    private final HoldStore holds;

    @Override
    public boolean hasSeatsTaken(UUID performanceId) {
        return !holds.takenSeatIdsNow(performanceId, null).isEmpty();
    }

    @Override
    public Map<String, String> takenPlaces(UUID performanceId) {
        return holds.takenPlaces(performanceId, UNKNOWN_ZONE);
    }
}
