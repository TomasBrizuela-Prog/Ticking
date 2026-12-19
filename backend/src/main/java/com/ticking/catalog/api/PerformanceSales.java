package com.ticking.catalog.api;

import java.util.Map;
import java.util.UUID;

/**
 * Tells the catalog what of a performance is already taken. Implemented by the module that owns
 * the seats, so the catalog never reads another module's tables.
 */
public interface PerformanceSales {

    /** Stands for places whose zone was not recorded: every zone has to be treated as sold. */
    String UNKNOWN_ZONE = "*";

    /** Whether any seat is sold, or held by someone who can still pay for it. */
    boolean hasSeatsTaken(UUID performanceId);

    /** Those places: price zone by place id, {@link #UNKNOWN_ZONE} when it was not recorded. */
    Map<String, String> takenPlaces(UUID performanceId);
}
