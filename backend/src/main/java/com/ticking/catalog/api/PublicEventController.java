package com.ticking.catalog.api;

import com.fasterxml.jackson.annotation.JsonRawValue;
import com.ticking.catalog.domain.Event;
import com.ticking.catalog.domain.EventRepository;
import com.ticking.catalog.domain.EventStatus;
import com.ticking.catalog.domain.ZonePrice;
import com.ticking.shared.api.ApiException;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** What anyone can see: published events, with final prices only. */
@RestController
@RequestMapping("/api/events")
@RequiredArgsConstructor
class PublicEventController {

    private final EventRepository events;

    @GetMapping
    List<PublicEvent> list() {
        return events.findByStatusOrderByStartsAt(EventStatus.PUBLISHED).stream()
                .map(PublicEvent::of)
                .toList();
    }

    /** Drafts are answered like unknown events. */
    @GetMapping("/{id}")
    PublicEvent get(@PathVariable("id") UUID id) {
        return events.findById(id)
                .filter(event -> event.getStatus() == EventStatus.PUBLISHED)
                .map(PublicEvent::of)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "There is no event with that id."));
    }

    record PublicEvent(
            UUID id,
            String name,
            String category,
            String description,
            String flyerUrl,
            String venueId,
            String venueName,
            String city,
            List<PublicPerformance> performances,
            List<PublicPrice> prices,
            @JsonRawValue String presentation) {

        static PublicEvent of(Event event) {
            return new PublicEvent(
                    event.getId(),
                    event.getName(),
                    event.getCategory(),
                    event.getDescription(),
                    event.getFlyer(),
                    event.getVenueId(),
                    event.getVenueName(),
                    event.getCity(),
                    event.sortedPerformances().stream()
                            .map(item -> new PublicPerformance(item.id(), item.startsAt()))
                            .toList(),
                    event.getPrices().stream()
                            .sorted(Comparator.comparing(ZonePrice::zoneId))
                            .map(price -> new PublicPrice(price.zoneId(), price.zoneName(), price.finalPrice()))
                            .toList(),
                    event.getPresentation());
        }
    }

    record PublicPerformance(UUID id, Instant startsAt) {}

    /** The price the buyer pays, in cents. */
    record PublicPrice(String zoneId, String zoneName, long price) {}
}
