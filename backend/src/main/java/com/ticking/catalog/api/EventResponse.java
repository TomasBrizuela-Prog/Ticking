package com.ticking.catalog.api;

import com.ticking.catalog.domain.Event;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;

/** Summary of an event for the back office. */
public record EventResponse(
        UUID id, UUID organizationId, String name, String venueName, Instant startsAt, String status) {

    static EventResponse of(Event event) {
        return new EventResponse(
                event.getId(),
                event.getOrganizationId(),
                event.getName(),
                event.getVenueName(),
                event.getStartsAt(),
                event.getStatus().name().toLowerCase(Locale.ROOT));
    }
}
