package com.ticking.queue.api;

import java.util.UUID;

/** What the queue needs to know about seats. Implemented by the reservations module. */
public interface PerformanceStock {

    /** Every place of the performance is paid for, so nobody waiting will get one. */
    boolean isSoldOut(UUID eventId, UUID performanceId);
}
