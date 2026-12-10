package com.ticking.catalog.api;

import com.ticking.catalog.domain.Event;
import java.time.Instant;
import java.util.UUID;

public record EventResponse(UUID id, UUID organizationId, String name, String venueName, Instant startsAt) {

    static EventResponse of(Event event) {
        return new EventResponse(
                event.getId(),
                event.getOrganizationId(),
                event.getName(),
                event.getVenueName(),
                event.getStartsAt());
    }
}
