package com.ticking.catalog.api;

import java.util.UUID;

/**
 * Tells the catalog whether a performance already has seats taken. Implemented by the module
 * that owns them, so the catalog never reads another module's tables.
 */
public interface PerformanceSales {

    /** Whether any seat is sold, or held by someone who can still pay for it. */
    boolean hasSeatsTaken(UUID performanceId);
}
