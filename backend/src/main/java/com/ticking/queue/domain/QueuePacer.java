package com.ticking.queue.domain;

import com.ticking.shared.api.Schedulers;
import com.ticking.catalog.api.EventDirectory;
import com.ticking.queue.api.PerformanceStock;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Moves every queue forward and tells whoever is listening. Several instances can run it: each
 * admission is one atomic script that respects the interval and the limit of active buyers.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class QueuePacer {

    private final QueueSettingsStore settings;
    private final QueueLine line;
    private final EventDirectory events;
    private final PerformanceStock stock;
    private final QueueBroadcaster broadcaster;

    @Scheduled(
            scheduler = Schedulers.QUEUE,
            fixedDelayString = "${ticking.queue.tick-interval}",
            initialDelayString = "${ticking.queue.tick-interval}")
    public void tick() {
        try {
            settings.findEnabled().forEach(this::advance);
        } catch (QueueUnavailableException exception) {
            log.warn("The queues are stopped: Redis is not available");
        }
        broadcaster.broadcast();
    }

    private void advance(QueueSettings queue) {
        boolean onSale = events.findOnSale(queue.eventId())
                .flatMap(event -> event.performance(queue.performanceId()))
                .isPresent();
        if (onSale && !stock.isSoldOut(queue.eventId(), queue.performanceId())) {
            line.admit(queue);
        }
    }
}
