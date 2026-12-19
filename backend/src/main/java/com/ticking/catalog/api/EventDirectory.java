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

    /** Only published events can be sold, and only the performances that have not started. */
    @Transactional(readOnly = true)
    public Optional<EventOnSale> findOnSale(UUID id) {
        return events.findById(id)
                .filter(event -> event.isOnSaleAt(Instant.now()))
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
        return new ManagedEvent(event.getId(), event.getName(), event.getVenueId(), performancesOf(event));
    }

    private static EventOnSale describe(Event event) {
        return new EventOnSale(
                event.getId(),
                event.getName(),
                event.getVenueId(),
                event.getVenueName() + ", " + event.getCity(),
                performancesOf(event).stream()
                        .filter(performance -> performance.startsAt().isAfter(Instant.now()))
                        .toList(),
                event.getPrices().stream()
                        .map(price -> new Price(price.zoneId(), price.zoneName(), price.finalPrice()))
                        .collect(Collectors.toMap(Price::zoneId, Function.identity())),
                event.getOrganizationId(),
                event.getPurchaseLimit());
    }

    private static List<Performance> performancesOf(Event event) {
        return event.sortedPerformances().stream()
                .filter(performance -> !performance.isCancelled())
                .map(performance -> new Performance(performance.id(), performance.startsAt()))
                .toList();
    }

    /** One date and time of an event; each one is sold on its own. */
    public record Performance(UUID id, Instant startsAt) {}

    /** The venue is null while a draft has none. */
    public record ManagedEvent(UUID id, String name, String venueId, List<Performance> performances) {}

    /** Prices are by zone id. */
    public record EventOnSale(
            UUID id,
            String name,
            String venueId,
            String venueLabel,
            List<Performance> performances,
            Map<String, Price> prices,
            UUID organizationId,
            int purchaseLimit) {

        public Optional<Performance> performance(UUID performanceId) {
            return performances.stream()
                    .filter(candidate -> candidate.id().equals(performanceId))
                    .findFirst();
        }
    }

    /** The final price the buyer pays, in cents. */
    public record Price(String zoneId, String zoneName, long amount) {}
}
