package com.ticking.reservations.api;

import com.ticking.auth.api.UserScope;
import com.ticking.catalog.api.EventDirectory;
import com.ticking.reservations.domain.HoldService;
import com.ticking.shared.api.RateLimited;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Public: which places of an event are left. A signed-in buyer's own hold counts as free. */
@RestController
@RequiredArgsConstructor
class InventoryController {

    private final HoldService holds;
    private final UserScope scope;

    @GetMapping("/api/events/{eventId}/inventory")
    @RateLimited("inventory")
    InventoryResponse inventory(
            @PathVariable("eventId") UUID eventId,
            @RequestParam("performanceId") UUID performanceId,
            Authentication authentication) {
        UUID viewer = authentication == null ? null : scope.userId(authentication);
        HoldService.Availability availability = holds.availability(eventId, performanceId, viewer);
        return new InventoryResponse(
                eventId,
                performanceId,
                availability.event().venueId(),
                availability.event().prices().values().stream()
                        .sorted(Comparator.comparing(EventDirectory.Price::zoneId))
                        .map(price -> new ZoneResponse(price.zoneId(), price.zoneName(), price.amount()))
                        .toList(),
                availability.takenSeatIds(),
                availability.standing());
    }

    /** Places left in each performance, for the event page. */
    @GetMapping("/api/events/{eventId}/availability")
    @RateLimited("availability")
    List<HoldService.PerformanceAvailability> overview(@PathVariable("eventId") UUID eventId) {
        return holds.overview(eventId);
    }

    record InventoryResponse(
            UUID eventId,
            UUID performanceId,
            String venueId,
            List<ZoneResponse> priceZones,
            List<String> soldSeatIds,
            List<HoldService.StandingAvailability> standing) {}

    record ZoneResponse(String id, String name, long price) {}
}
