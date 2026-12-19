package com.ticking.catalog.domain;

import com.ticking.catalog.api.PerformanceSales;
import com.ticking.payments.api.SellerDirectory;
import com.ticking.shared.api.ApiException;
import com.ticking.venues.api.VenueDirectory;
import java.time.Instant;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Creates and updates events. A draft may be incomplete; a published event may not. */
@Service
@RequiredArgsConstructor
public class EventEditor {

    private final EventRepository events;
    private final VenueDirectory venues;
    private final List<PerformanceSales> sales;
    private final SellerDirectory sellers;

    /** Idempotent: the event id is chosen by the client and is the primary key. */
    @Transactional
    public Event save(UUID id, UUID organizationId, Changes changes) {
        Event event = events.findForUpdate(id)
                .orElseGet(() -> new Event(id, organizationId, changes.name(), "", null));
        if (event.getCancelledAt() != null) {
            throw new ApiException(HttpStatus.CONFLICT, "A cancelled event cannot be changed.");
        }
        boolean goingLive =
                changes.status() == EventStatus.PUBLISHED && event.getStatus() != EventStatus.PUBLISHED;
        event.describe(changes.name(), changes.category(), changes.description(), changes.flyer());
        event.inform(changes.doorsOpen(), changes.address(), changes.minimumAge());
        requireUnsold(event, changes);
        requireSamePricesWhereSold(event, changes);
        event.limitPurchases(changes.purchaseLimit());
        event.schedule(changes.performances());
        placeAndPrice(event, changes);
        if (changes.status() == EventStatus.PUBLISHED) {
            requireComplete(event);
        }
        if (goingLive && !sellers.canSell(event.getOrganizationId())) {
            throw invalid("Connect the Mercado Pago account of your organization before publishing.");
        }
        event.changeStatus(changes.status());
        return events.save(event);
    }

    /** What the organizer can no longer change because somebody already has seats. */
    @Transactional(readOnly = true)
    public Locks locksOf(Event event) {
        Set<String> zones = new HashSet<>();
        List<UUID> performances = new ArrayList<>();
        for (Performance performance : event.getPerformances()) {
            if (sales.stream().anyMatch(seats -> seats.hasSeatsTaken(performance.id()))) {
                performances.add(performance.id());
                sales.forEach(seats -> zones.addAll(seats.takenPlaces(performance.id()).values()));
            }
        }
        if (zones.contains(PerformanceSales.UNKNOWN_ZONE)) {
            zones.remove(PerformanceSales.UNKNOWN_ZONE);
            event.getPrices().forEach(price -> zones.add(price.zoneId()));
        }
        return new Locks(!performances.isEmpty(), zones, performances);
    }

    /** Buyers of a zone paid its price: it stays, and so does the zone. */
    private void requireSamePricesWhereSold(Event event, Changes changes) {
        Set<String> locked = locksOf(event).zoneIds();
        boolean changed = event.getPrices().stream()
                .filter(price -> locked.contains(price.zoneId()))
                .anyMatch(price -> !Objects.equals(changes.basePrices().get(price.zoneId()), price.basePrice()));
        if (changed) {
            throw new ApiException(
                    HttpStatus.CONFLICT, "The price of a zone with tickets sold or held cannot change.");
        }
    }

    /** Moving or removing what already has buyers would put their seats on sale again. */
    private void requireUnsold(Event event, Changes changes) {
        boolean moved = event.getVenueId() != null && !event.getVenueId().equals(changes.venueId());
        if (moved && locksOf(event).venue()) {
            throw new ApiException(HttpStatus.CONFLICT, "The venue cannot change once tickets are sold or held.");
        }
        boolean affectsBuyers = event.getPerformances().stream()
                .filter(performance -> !performance.isCancelled())
                .filter(performance -> !changes.performances().contains(performance.startsAt()))
                .anyMatch(performance -> sales.stream().anyMatch(seats -> seats.hasSeatsTaken(performance.id())));
        if (affectsBuyers) {
            throw new ApiException(
                    HttpStatus.CONFLICT, "A performance with tickets sold or held cannot be removed. Reschedule or cancel it instead.");
        }
    }

    private void placeAndPrice(Event event, Changes changes) {
        if (changes.venueId() == null || changes.venueId().isBlank()) {
            event.placeAt(null, "", null);
            event.price(List.of());
            return;
        }
        VenueDirectory.VenueInfo venue =
                venues.find(changes.venueId()).orElseThrow(() -> invalid("That venue does not exist."));
        event.placeAt(venue.id(), venue.name(), venue.city());
        Map<String, String> zoneNames = venue.zones().stream()
                .collect(Collectors.toMap(VenueDirectory.Zone::id, VenueDirectory.Zone::name));
        event.price(changes.basePrices().entrySet().stream()
                .map(price -> {
                    String zoneName = zoneNames.get(price.getKey());
                    if (zoneName == null) {
                        throw invalid("The venue has no zone \"" + price.getKey() + "\".");
                    }
                    return new ZonePrice(price.getKey(), zoneName, price.getValue());
                })
                .toList());
    }

    private void requireComplete(Event event) {
        if (event.getPerformances().isEmpty()) {
            throw invalid("Add at least one performance before publishing.");
        }
        if (event.getVenueId() == null) {
            throw invalid("Choose a venue before publishing.");
        }
        int zones = venues.find(event.getVenueId()).map(venue -> venue.zones().size()).orElse(0);
        boolean priced = event.getPrices().size() == zones
                && event.getPrices().stream().allMatch(price -> price.basePrice() > 0);
        if (!priced) {
            throw invalid("Every zone needs a price before publishing.");
        }
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, message);
    }

    /** Base prices are keyed by zone id. */
    public record Changes(
            String name,
            String category,
            String description,
            String flyer,
            List<Instant> performances,
            String venueId,
            Map<String, Long> basePrices,
            EventStatus status,
            LocalTime doorsOpen,
            String address,
            Integer minimumAge,
            int purchaseLimit) {}

    /** {@code venue} is true when the venue cannot change any more. */
    public record Locks(boolean venue, Set<String> zoneIds, List<UUID> performanceIds) {}
}
