package com.ticking.reservations.domain;

import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Gives back the seats of holds that ran out. Nothing depends on it running on time: an expired
 * claim is already ignored by the seat map and cleared when someone takes the seat; this only
 * keeps the tables small.
 */
@Component
@RequiredArgsConstructor
public class ExpiredHolds {

    private final HoldStore holds;

    @Scheduled(
            fixedDelayString = "${ticking.reservations.expired-holds-interval:30s}",
            initialDelayString = "${ticking.reservations.expired-holds-interval:30s}")
    public void release() {
        holds.releaseAllExpired();
    }
}
