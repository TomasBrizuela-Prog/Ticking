package com.ticking.catalog.api;

import com.ticking.catalog.domain.Event;
import com.ticking.catalog.domain.EventRepository;
import com.ticking.catalog.domain.EventStatus;
import com.ticking.catalog.domain.ZonePrice;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** What other modules may ask about events. */
@Component
@RequiredArgsConstructor
public class EventDirectory {

    private final EventRepository events;

    /** Only published events can be sold. */
    @Transactional(readOnly = true)
    public Optional<EventOnSale> findOnSale(UUID id) {
        return events.findById(id)
                .filter(event -> event.getStatus() == EventStatus.PUBLISHED)
                .map(EventDirectory::describe);
    }

    /** Every event, for admins. */
    @Transactional(readOnly = true)
    public List<ManagedEvent> all() {
        return events.findAllByOrderByStartsAt().stream().map(EventDirectory::manage).toList();
    }

    /** The events of some organizations. */
    @Transactional(readOnly = true)
    public List<ManagedEvent> ofOrganizations(Collection<UUID> organizationIds) {
        return events.findByOrganizationIdInOrderByStartsAt(organizationIds).stream()
                .map(EventDirectory::manage)
                .toList();
    }

    private static ManagedEvent manage(Event event) {
        return new ManagedEvent(event.getId(), event.getName(), event.getVenueId());
    }

    private static EventOnSale describe(Event event) {
        return new EventOnSale(
                event.getId(),
                event.getName(),
                event.getVenueId(),
                event.getVenueName() + ", " + event.getCity(),
                event.getStartsAt(),
                event.getPrices().stream()
                        .map(price -> new Price(price.zoneId(), price.zoneName(), price.finalPrice()))
                        .collect(Collectors.toMap(Price::zoneId, Function.identity())));
    }

    /** The venue is null while a draft has none. */
    public record ManagedEvent(UUID id, String name, String venueId) {}

    /** Prices are by zone id. */
    public record EventOnSale(
            UUID id, String name, String venueId, String venueLabel, Instant startsAt, Map<String, Price> prices) {}

    /** The final price the buyer pays, in cents. */
    public record Price(String zoneId, String zoneName, long amount) {}
}
