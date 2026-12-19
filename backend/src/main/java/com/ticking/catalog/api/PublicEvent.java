package com.ticking.catalog.api;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonRawValue;
import com.ticking.catalog.domain.Event;
import com.ticking.catalog.domain.ZonePrice;
import java.time.Instant;
import java.time.LocalTime;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

/** An event as anyone sees it: final prices and the performances still to happen. */
record PublicEvent(
        UUID id,
        String name,
        String category,
        String description,
        String flyerUrl,
        String thumbnailUrl,
        String venueId,
        String venueName,
        String city,
        @JsonFormat(pattern = "HH:mm") LocalTime doorsOpen,
        String address,
        Integer minimumAge,
        List<PublicPerformance> performances,
        List<PublicPrice> prices,
        @JsonRawValue String presentation,
        boolean cancelled,
        int purchaseLimit) {

    static PublicEvent of(Event event) {
        Instant now = Instant.now();
        return new PublicEvent(
                event.getId(),
                event.getName(),
                event.getCategory(),
                event.getDescription(),
                FlyerUrls.url(event.getFlyer()),
                FlyerUrls.thumbnail(event.getFlyer()),
                event.getVenueId(),
                event.getVenueName(),
                event.getCity(),
                event.getDoorsOpen(),
                event.getAddress(),
                event.getMinimumAge(),
                event.sortedPerformances().stream()
                        .filter(item -> item.startsAt().isAfter(now))
                        .map(item -> new PublicPerformance(item.id(), item.startsAt(), item.isCancelled()))
                        .toList(),
                event.getPrices().stream()
                        .sorted(Comparator.comparing(ZonePrice::zoneId))
                        .map(price -> new PublicPrice(price.zoneId(), price.zoneName(), price.finalPrice()))
                        .toList(),
                event.getPresentation(),
                event.getCancelledAt() != null,
                event.getPurchaseLimit());
    }

    static List<PublicEvent> of(List<Event> events) {
        return events.stream().map(PublicEvent::of).toList();
    }

    record PublicPerformance(UUID id, Instant startsAt, boolean cancelled) {}

    /** The price the buyer pays, in cents. */
    record PublicPrice(String zoneId, String zoneName, long price) {}
}
