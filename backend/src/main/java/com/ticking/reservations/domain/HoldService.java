package com.ticking.reservations.domain;

import com.ticking.catalog.api.EventDirectory;
import com.ticking.catalog.api.EventDirectory.EventOnSale;
import com.ticking.shared.api.ApiException;
import com.ticking.venues.api.SeatMap;
import com.ticking.venues.api.VenueDirectory;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Takes seats for a buyer while they pay. */
@Service
public class HoldService {

    public static final int MAX_SEATS = 8;
    private static final String STANDING = ":standing:";

    private final HoldStore holds;
    private final EventDirectory events;
    private final VenueDirectory venues;
    private final Duration holdDuration;

    public HoldService(
            HoldStore holds,
            EventDirectory events,
            VenueDirectory venues,
            @Value("${ticking.reservations.hold-duration:10m}") Duration holdDuration) {
        this.holds = holds;
        this.events = events;
        this.venues = venues;
        this.holdDuration = holdDuration;
    }

    /**
     * Holds all the requested seats or none. Repeating the request with the same key returns the
     * same hold. A new hold replaces the user's previous one for the event.
     */
    @Transactional
    public Hold create(UUID userId, UUID eventId, List<String> seatIds, String idempotencyKey) {
        holds.lock("hold:" + userId + ":" + eventId);
        Optional<Hold> repeated = holds.findByKey(userId, idempotencyKey);
        if (repeated.isPresent()) {
            return repeated
                    .filter(hold -> hold.isActiveAt(Instant.now()))
                    .orElseThrow(() -> new ApiException(HttpStatus.GONE, "That hold has expired."));
        }
        if (seatIds.isEmpty() || seatIds.size() > MAX_SEATS || Set.copyOf(seatIds).size() != seatIds.size()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Choose between 1 and " + MAX_SEATS + " seats.");
        }
        EventOnSale event = onSale(eventId);
        SeatMap seatMap = seatMap(event);

        holds.releaseExpired(eventId);
        holds.findActive(userId, eventId).ifPresent(previous -> holds.release(previous.id()));
        UUID holdId = UUID.randomUUID();
        holds.insert(holdId, userId, eventId, idempotencyKey, Instant.now().plus(holdDuration));
        claimNumberedSeats(holdId, event, seatMap, seatIds);
        claimStandingPlaces(holdId, event, seatMap, seatIds);
        return holds.find(holdId).orElseThrow();
    }

    @Transactional(readOnly = true)
    public Optional<Hold> active(UUID userId, UUID eventId) {
        return holds.findActive(userId, eventId);
    }

    /** Only the owner can release a hold; releasing twice is harmless. */
    @Transactional
    public void release(UUID userId, UUID holdId) {
        holds.find(holdId)
                .filter(hold -> hold.userId().equals(userId))
                .ifPresent(hold -> holds.release(holdId));
    }

    @Transactional(readOnly = true)
    public Availability availability(UUID eventId, UUID viewerId) {
        EventOnSale event = onSale(eventId);
        SeatMap seatMap = seatMap(event);
        Set<String> taken = holds.takenSeatIds(eventId, viewerId);
        List<String> takenSeats = seatMap.seats().stream()
                .map(SeatMap.Seat::id)
                .filter(taken::contains)
                .toList();
        List<StandingAvailability> standing = seatMap.standingAreas().stream()
                .map(area -> {
                    String prefix = event.venueId() + ":" + area.sectorId() + STANDING;
                    long used = taken.stream().filter(id -> id.startsWith(prefix)).count();
                    return new StandingAvailability(
                            area.zoneId(), area.capacity(), (int) Math.max(0, area.capacity() - used));
                })
                .toList();
        return new Availability(event, takenSeats, standing);
    }

    private void claimNumberedSeats(UUID holdId, EventOnSale event, SeatMap seatMap, List<String> seatIds) {
        Map<String, SeatMap.Seat> existing =
                seatMap.seats().stream().collect(Collectors.toMap(SeatMap.Seat::id, Function.identity()));
        // Always in the same order, so two buyers cannot deadlock each other.
        seatIds.stream().filter(id -> !id.contains(STANDING)).sorted().forEach(id -> {
            SeatMap.Seat seat = existing.get(id);
            if (seat == null) {
                throw unavailable();
            }
            ClaimedSeat claim = new ClaimedSeat(
                    id, seat.sectorId(), seat.sectorName(), seat.row(), seat.number(), seat.gate(),
                    priceOf(event, seat.zoneId()));
            if (!holds.claim(event.id(), holdId, claim)) {
                throw unavailable();
            }
        });
    }

    /** Standing places are interchangeable: the request says how many, the server picks which. */
    private void claimStandingPlaces(UUID holdId, EventOnSale event, SeatMap seatMap, List<String> seatIds) {
        Map<String, Long> wanted = seatIds.stream()
                .filter(id -> id.contains(STANDING))
                .sorted(Comparator.naturalOrder())
                .collect(Collectors.groupingBy(
                        id -> id.substring(0, id.indexOf(STANDING)), LinkedHashMap::new, Collectors.counting()));
        wanted.forEach((prefix, count) -> {
            SeatMap.StandingArea area = seatMap.standingAreas().stream()
                    .filter(candidate -> prefix.equals(event.venueId() + ":" + candidate.sectorId()))
                    .findFirst()
                    .orElseThrow(HoldService::unavailable);
            claimInArea(holdId, event, area, count.intValue());
        });
    }

    private void claimInArea(UUID holdId, EventOnSale event, SeatMap.StandingArea area, int count) {
        holds.lock("standing:" + event.id() + ":" + area.sectorId());
        Set<String> taken = holds.takenSeatIds(event.id(), null);
        List<String> free = new ArrayList<>();
        for (int place = 1; place <= area.capacity() && free.size() < count; place++) {
            String id = area.placeId(event.venueId(), place);
            if (!taken.contains(id)) {
                free.add(id);
            }
        }
        if (free.size() < count) {
            throw unavailable();
        }
        long price = priceOf(event, area.zoneId());
        for (String id : free) {
            ClaimedSeat claim =
                    new ClaimedSeat(id, area.sectorId(), area.name(), null, null, area.gate(), price);
            if (!holds.claim(event.id(), holdId, claim)) {
                throw unavailable();
            }
        }
    }

    private EventOnSale onSale(UUID eventId) {
        return events.findOnSale(eventId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "There is no event with that id."));
    }

    private SeatMap seatMap(EventOnSale event) {
        return venues.seatMap(event.venueId())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "The venue of this event is gone."));
    }

    private static long priceOf(EventOnSale event, String zoneId) {
        EventDirectory.Price price = event.prices().get(zoneId);
        if (price == null) {
            throw unavailable();
        }
        return price.amount();
    }

    private static ApiException unavailable() {
        return new ApiException(HttpStatus.CONFLICT, "That seat is no longer available.");
    }

    public record Availability(EventOnSale event, List<String> takenSeatIds, List<StandingAvailability> standing) {}

    public record StandingAvailability(String zoneId, int capacity, int remaining) {}
}
