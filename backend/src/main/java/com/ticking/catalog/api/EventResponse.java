package com.ticking.catalog.api;

import com.ticking.catalog.domain.Event;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/** Summary of an event for the back office. */
public record EventResponse(
        UUID id,
        UUID organizationId,
        String name,
        String venueName,
        Instant startsAt,
        List<Item> performances,
        String status) {

    record Item(UUID id, Instant startsAt) {}

    static EventResponse of(Event event) {
        return new EventResponse(
                event.getId(),
                event.getOrganizationId(),
                event.getName(),
                event.getVenueName(),
                event.getStartsAt(),
                event.sortedPerformances().stream()
                        .map(performance -> new Item(performance.id(), performance.startsAt()))
                        .toList(),
                event.getStatus().name().toLowerCase(Locale.ROOT));
    }
}
