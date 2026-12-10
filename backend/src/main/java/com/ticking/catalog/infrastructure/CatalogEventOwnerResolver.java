package com.ticking.catalog.infrastructure;

import com.ticking.auth.api.EventOwnerResolver;
import com.ticking.catalog.domain.Event;
import com.ticking.catalog.domain.EventRepository;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
class CatalogEventOwnerResolver implements EventOwnerResolver {

    private final EventRepository events;

    @Override
    public Optional<UUID> organizationOf(UUID eventId) {
        return events.findById(eventId).map(Event::getOrganizationId);
    }
}
