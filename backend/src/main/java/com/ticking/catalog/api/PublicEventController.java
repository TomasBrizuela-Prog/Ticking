package com.ticking.catalog.api;

import com.ticking.catalog.domain.EventRepository;
import com.ticking.catalog.domain.EventSearch;
import com.ticking.catalog.domain.PublicCatalog;
import com.ticking.shared.api.ApiException;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** What anyone can see: published events that have not happened, with final prices only. */
@RestController
@RequestMapping("/api/events")
@RequiredArgsConstructor
class PublicEventController {

    /** Dates in the filters are days in Argentina. */
    private static final ZoneId ZONE = ZoneId.of("America/Argentina/Buenos_Aires");

    private final PublicCatalog catalog;
    private final EventRepository events;

    /** One page of events. Prices are final, in cents; every filter is optional. */
    @GetMapping
    EventPage list(
            @RequestParam(name = "text", required = false) @Size(max = 100) String text,
            @RequestParam(name = "city", required = false) String city,
            @RequestParam(name = "category", required = false) String category,
            @RequestParam(name = "from", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
                    LocalDate from,
            @RequestParam(name = "to", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
                    LocalDate to,
            @RequestParam(name = "minPrice", required = false) @Min(0) Long minPrice,
            @RequestParam(name = "maxPrice", required = false) @Min(0) Long maxPrice,
            @RequestParam(name = "organizers", defaultValue = "false") boolean organizersOnly,
            @RequestParam(name = "sort", defaultValue = "date") String sort,
            @RequestParam(name = "page", defaultValue = "0") @Min(0) @Max(10_000) int page,
            @RequestParam(name = "size", defaultValue = "12") @Min(1) @Max(50) int size) {
        EventSearch.Criteria criteria = new EventSearch.Criteria(
                text,
                city,
                category,
                startOf(from),
                to == null ? null : startOf(to.plusDays(1)),
                minPrice,
                maxPrice,
                null,
                organizersOnly);
        EventSearch.Order order = "newest".equals(sort) ? EventSearch.Order.NEWEST : EventSearch.Order.SOONEST;
        PublicCatalog.Page found = catalog.find(criteria, order, page, size);
        return new EventPage(PublicEvent.of(found.events()), page, size, found.total());
    }

    @GetMapping("/featured")
    List<PublicEvent> featured() {
        return PublicEvent.of(catalog.featured());
    }

    @GetMapping("/most-searched")
    List<PublicEvent> mostSearched() {
        return PublicEvent.of(catalog.mostSearched());
    }

    @GetMapping("/this-week")
    List<PublicEvent> thisWeek(@RequestParam("city") String city) {
        return PublicEvent.of(catalog.thisWeek(city));
    }

    @GetMapping("/movies")
    List<PublicEvent> movies() {
        return PublicEvent.of(catalog.movies());
    }

    @GetMapping("/categories")
    List<CategoryCount> categories() {
        return catalog.countByCategory().entrySet().stream()
                .map(entry -> new CategoryCount(entry.getKey(), entry.getValue()))
                .toList();
    }

    /** Drafts and finished events are answered like unknown ones. */
    @GetMapping("/{id}")
    PublicEvent get(@PathVariable("id") UUID id) {
        return events.findById(id)
                .filter(event -> event.isAnnouncedAt(Instant.now()))
                .map(PublicEvent::of)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "There is no event with that id."));
    }

    private static Instant startOf(LocalDate day) {
        return day == null ? null : day.atStartOfDay(ZONE).toInstant();
    }

    record EventPage(List<PublicEvent> items, int page, int size, long total) {}

    record CategoryCount(String category, long count) {}
}
