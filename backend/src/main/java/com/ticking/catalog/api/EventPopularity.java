package com.ticking.catalog.api;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * Tells the catalog how much each event sells. Implemented by the module that owns the sales, so
 * the catalog never reads another module's tables.
 */
public interface EventPopularity {

    /** Tickets sold since then, by event id; events without sales are left out. */
    Map<UUID, Integer> ticketsSoldSince(Instant since);
}
