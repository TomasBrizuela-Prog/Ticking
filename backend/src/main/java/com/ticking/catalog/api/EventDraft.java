package com.ticking.catalog.api;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.ticking.catalog.domain.Event;
import com.ticking.catalog.domain.EventEditor;
import com.ticking.catalog.domain.EventStatus;
import com.ticking.catalog.domain.ZonePrice;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.stream.Collectors;

/** An event as the organizer edits it. The same shape is read and written. */
record EventDraft(
        UUID organizationId,
        @NotBlank @Size(max = 160) String name,
        @NotNull @Pattern(regexp = "recitales|deportes|teatro|cine|festivales") String category,
        @NotNull @Size(max = 2000) String description,
        // About 2 MB of image once encoded.
        @Size(max = 2_900_000) @Pattern(regexp = "data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+") String flyerUrl,
        @NotNull @Size(max = 30) List<@Valid @NotNull Performance> performances,
        String venueId,
        @NotNull @Size(max = 30) List<@Valid @NotNull Price> prices,
        @NotNull @Pattern(regexp = "draft|published") String status) {

    /** Organizers type dates and times as they are in Argentina. */
    private static final ZoneId ZONE = ZoneId.of("America/Argentina/Buenos_Aires");

    EventEditor.Changes toChanges() {
        return new EventEditor.Changes(
                name,
                category,
                description,
                flyerUrl,
                performances.stream()
                        .map(item -> LocalDateTime.of(item.date(), item.time()).atZone(ZONE).toInstant())
                        .distinct()
                        .toList(),
                venueId,
                prices.stream().collect(Collectors.toMap(Price::zoneId, Price::basePrice, (first, second) -> second)),
                EventStatus.valueOf(status.toUpperCase(Locale.ROOT)));
    }

    static EventDraft of(Event event) {
        return new EventDraft(
                event.getOrganizationId(),
                event.getName(),
                event.getCategory(),
                event.getDescription(),
                event.getFlyer(),
                event.sortedPerformances().stream()
                        .map(performance -> ZonedDateTime.ofInstant(performance.startsAt(), ZONE))
                        .map(time -> new Performance(time.toLocalDate(), time.toLocalTime()))
                        .toList(),
                event.getVenueId(),
                event.getPrices().stream()
                        .sorted(Comparator.comparing(ZonePrice::zoneId))
                        .map(price -> new Price(price.zoneId(), price.zoneName(), price.basePrice()))
                        .toList(),
                event.getStatus().name().toLowerCase(Locale.ROOT));
    }

    record Performance(@NotNull LocalDate date, @NotNull @JsonFormat(pattern = "HH:mm") LocalTime time) {}

    /** The zone name is only informative: the venue decides it. */
    record Price(@NotBlank String zoneId, String zoneName, @PositiveOrZero @Max(10_000_000_000L) long basePrice) {}
}
