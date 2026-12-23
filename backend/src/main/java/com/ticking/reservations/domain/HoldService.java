package com.ticking.reservations.domain;

import com.ticking.catalog.api.EventDirectory;
import com.ticking.catalog.api.EventDirectory.EventOnSale;
import com.ticking.payments.api.SellerDirectory;
import com.ticking.queue.api.QueueGate;
import com.ticking.shared.api.ApiException;
import com.ticking.venues.api.SeatMap;
import com.ticking.venues.api.VenueDirectory;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Takes seats for a buyer while they pay. An account may have up to the event's purchase limit for
 * each performance, counting what it already bought and what it holds.
 */
@Service
public class HoldService {

    /** The highest purchase limit an event may set. */
    public static final int MAX_SEATS = 20;
    private static final String STANDING = ":standing:";

    private final HoldStore holds;
    private final EventDirectory events;
    private final VenueDirectory venues;
    private final SellerDirectory sellers;
    private final Duration holdDuration;
    private final QueueGate queue;

    public HoldService(
            HoldStore holds,
            EventDirectory events,
            VenueDirectory venues,
            SellerDirectory sellers,
            QueueGate queue,
            @Value("${ticking.reservations.hold-duration:10m}") Duration holdDuration) {
        this.holds = holds;
        this.events = events;
        this.venues = venues;
        this.sellers = sellers;
        this.queue = queue;
        this.holdDuration = holdDuration;
    }

    /**
     * Holds all the requested places or none: seats by id, standing places by zone and quantity,
     * which the server assigns. Repeating the request with the same key returns the
     * same hold. A new hold replaces the user's previous one for the performance.
     */
    @Transactional
    public Hold create(
            UUID userId, UUID eventId, UUID performanceId, Selection selection, String idempotencyKey,
            String admission) {
        queue.requireAdmission(userId, performanceId, admission);
        holds.lock("hold:" + userId + ":" + performanceId);
        Optional<Hold> repeated = holds.findByKey(userId, idempotencyKey);
        if (repeated.isPresent()) {
            return repeated
                    .filter(hold -> hold.isActiveAt(Instant.now()))
                    .orElseThrow(() -> new ApiException(HttpStatus.GONE, "That hold has expired."));
        }
        int places = requireValid(selection);
        EventOnSale event = onSale(eventId);
        requirePerformance(event, performanceId);
        requireSellable(event);
        SeatMap seatMap = seatMap(event);

        // A buyer's own hold that ran out would block the new one; the rest is cleared as it is claimed.
        holds.releaseExpiredOf(userId, performanceId);
        holds.findActive(userId, performanceId).ifPresent(previous -> {
            requireNotInPayment(previous);
            holds.release(previous.id());
        });
        // After releasing: a hold being sold right now is waited for, and then counted.
        requireWithinLimit(event, userId, performanceId, places);
        UUID holdId = UUID.randomUUID();
        holds.insert(holdId, userId, eventId, performanceId, idempotencyKey, Instant.now().plus(holdDuration));
        Claims claims = new Claims(holdId, performanceId, event);
        claimNumberedSeats(claims, seatMap, selection.seatIds());
        claimStandingPlaces(claims, seatMap, selection.standing());
        return holds.find(holdId).orElseThrow();
    }

    /** Returns how many places are asked for. */
    private static int requireValid(Selection selection) {
        List<String> seatIds = selection.seatIds();
        List<StandingRequest> standing = selection.standing();
        int places = seatIds.size()
                + standing.stream().mapToInt(request -> Math.min(request.quantity(), MAX_SEATS + 1)).sum();
        boolean repeated = Set.copyOf(seatIds).size() != seatIds.size()
                || standing.stream().map(StandingRequest::zoneId).distinct().count() != standing.size();
        boolean empty = standing.stream().anyMatch(request -> request.quantity() < 1);
        if (places < 1 || places > MAX_SEATS || repeated || empty) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Choose between 1 and " + MAX_SEATS + " places.");
        }
        return places;
    }

    private void requireSellable(EventOnSale event) {
        if (!sellers.canSell(event.organizationId())) {
            throw new ApiException(HttpStatus.CONFLICT, "Ticket sales of this event are paused.");
        }
    }

    /**
     * The user's previous hold of the performance is replaced, so only what was bought is added.
     * The lock of {@link #create} keeps two requests of one user from passing at once.
     */
    private void requireWithinLimit(EventOnSale event, UUID userId, UUID performanceId, int places) {
        int bought = holds.boughtBy(userId, performanceId);
        if (bought + places > event.purchaseLimit()) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "You can buy up to " + event.purchaseLimit() + " tickets per performance with your account"
                            + (bought == 0 ? "." : ", and you already bought " + bought + "."),
                    "PURCHASE_LIMIT");
        }
    }

    @Transactional(readOnly = true)
    public Optional<Hold> active(UUID userId, UUID performanceId) {
        return holds.findActive(userId, performanceId);
    }

    /** Only the owner can release a hold; releasing twice is harmless. */
    @Transactional
    public void release(UUID userId, UUID holdId) {
        holds.findForUpdate(holdId)
                .filter(hold -> hold.userId().equals(userId))
                .ifPresent(hold -> {
                    requireNotInPayment(hold);
                    holds.release(holdId);
                });
    }

    private static void requireNotInPayment(Hold hold) {
        if (hold.inPayment()) {
            throw new ApiException(HttpStatus.CONFLICT, "A payment for these seats is in process.");
        }
    }

    @Transactional(readOnly = true)
    public Availability availability(UUID eventId, UUID performanceId, UUID viewerId) {
        EventOnSale event = onSale(eventId);
        requirePerformance(event, performanceId);
        SeatMap seatMap = seatMap(event);
        Set<String> taken = holds.takenSeatIds(performanceId, viewerId);
        List<String> takenSeats = seatMap.seats().stream()
                .map(SeatMap.Seat::id)
                .filter(taken::contains)
                .toList();
        return new Availability(event, takenSeats, standingAvailability(event, seatMap, taken));
    }

    /** How many places each performance has left, in total and by zone, soonest first. */
    @Transactional(readOnly = true)
    public List<PerformanceAvailability> overview(UUID eventId) {
        EventOnSale event = onSale(eventId);
        SeatMap seatMap = seatMap(event);
        Map<String, String> zoneOfSeat = seatMap.seats().stream()
                .collect(Collectors.toMap(SeatMap.Seat::id, SeatMap.Seat::zoneId));
        Map<String, Integer> seatsPerZone = new LinkedHashMap<>();
        seatMap.seats().forEach(seat -> seatsPerZone.merge(seat.zoneId(), 1, Integer::sum));
        return event.performances().stream()
                .map(performance -> {
                    Set<String> taken = holds.takenSeatIds(performance.id(), null);
                    Map<String, Integer> takenPerZone = new HashMap<>();
                    taken.stream()
                            .map(zoneOfSeat::get)
                            .filter(Objects::nonNull)
                            .forEach(zone -> takenPerZone.merge(zone, 1, Integer::sum));
                    List<ZoneAvailability> zones = new ArrayList<>();
                    seatsPerZone.forEach((zone, seats) -> zones.add(new ZoneAvailability(
                            zone, seats, seats - takenPerZone.getOrDefault(zone, 0), false)));
                    standingAvailability(event, seatMap, taken).forEach(area -> zones.add(new ZoneAvailability(
                            area.zoneId(), area.capacity(), area.remaining(), true)));
                    return new PerformanceAvailability(
                            performance.id(),
                            performance.startsAt(),
                            zones.stream().mapToInt(ZoneAvailability::capacity).sum(),
                            zones.stream().mapToInt(ZoneAvailability::available).sum(),
                            zones);
                })
                .toList();
    }

    /** Areas of one zone are counted together. */
    private static List<StandingAvailability> standingAvailability(
            EventOnSale event, SeatMap seatMap, Set<String> taken) {
        Map<String, StandingAvailability> byZone = new LinkedHashMap<>();
        for (SeatMap.StandingArea area : seatMap.standingAreas()) {
            String prefix = event.venueId() + ":" + area.sectorId() + STANDING;
            long used = taken.stream().filter(id -> id.startsWith(prefix)).count();
            byZone.merge(
                    area.zoneId(),
                    new StandingAvailability(
                            area.zoneId(),
                            area.name(),
                            area.capacity(),
                            (int) Math.max(0, area.capacity() - used)),
                    (first, next) -> new StandingAvailability(
                            first.zoneId(),
                            first.name(),
                            first.capacity() + next.capacity(),
                            first.remaining() + next.remaining()));
        }
        return List.copyOf(byZone.values());
    }

    private void claimNumberedSeats(Claims claims, SeatMap seatMap, List<String> seatIds) {
        if (seatIds.isEmpty()) {
            return;
        }
        Map<String, SeatMap.Seat> existing =
                seatMap.seats().stream().collect(Collectors.toMap(SeatMap.Seat::id, Function.identity()));
        // Holds that ran out and still have these seats give them up, without waiting for the job.
        holds.releaseExpiredAmong(claims.performanceId(), seatIds);
        // Always in the same order, so two buyers cannot deadlock each other.
        seatIds.stream().sorted().forEach(id -> {
            SeatMap.Seat seat = existing.get(id);
            if (seat == null) {
                throw unavailable();
            }
            ClaimedSeat claim = new ClaimedSeat(
                    id, seat.sectorId(), seat.zoneId(), seat.sectorName(), seat.row(), seat.number(), seat.gate(),
                    priceOf(claims.event(), seat.zoneId()));
            claim(claims, claim);
        });
    }

    /** Standing places are interchangeable: the request says how many, the server picks which. */
    private void claimStandingPlaces(Claims claims, SeatMap seatMap, List<StandingRequest> requests) {
        requests.stream().sorted(Comparator.comparing(StandingRequest::zoneId)).forEach(request -> {
            List<SeatMap.StandingArea> areas = seatMap.standingAreas().stream()
                    .filter(area -> area.zoneId().equals(request.zoneId()))
                    .sorted(Comparator.comparing(SeatMap.StandingArea::sectorId))
                    .toList();
            int missing = request.quantity();
            for (SeatMap.StandingArea area : areas) {
                missing -= claimInArea(claims, area, missing);
            }
            if (missing > 0) {
                throw unavailable();
            }
        });
    }

    /** Takes up to {@code count} free places of the area and says how many it took. */
    private int claimInArea(Claims claims, SeatMap.StandingArea area, int count) {
        if (count == 0) {
            return 0;
        }
        // One buyer at a time counts what is left, so the capacity cannot be exceeded.
        holds.lock("standing:" + claims.performanceId() + ":" + area.sectorId());
        // Read from the database, not the cache: this count decides how many places are left.
        Set<String> taken = holds.takenSeatIdsNow(claims.performanceId(), null);
        List<String> free = new ArrayList<>();
        for (int place = 1; place <= area.capacity() && free.size() < count; place++) {
            String id = area.placeId(claims.event().venueId(), place);
            if (!taken.contains(id)) {
                free.add(id);
            }
        }
        if (free.isEmpty()) {
            return 0;
        }
        holds.releaseExpiredAmong(claims.performanceId(), free);
        long price = priceOf(claims.event(), area.zoneId());
        for (String id : free) {
            claim(claims, new ClaimedSeat(
                    id, area.sectorId(), area.zoneId(), area.name(), null, null, area.gate(), price));
        }
        return free.size();
    }

    private void claim(Claims claims, ClaimedSeat seat) {
        if (!holds.claim(claims.event().id(), claims.performanceId(), claims.holdId(), seat)) {
            throw unavailable();
        }
    }

    private static void requirePerformance(EventOnSale event, UUID performanceId) {
        if (event.performance(performanceId).isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "This event has no performance with that id.");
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

    /** Where the seats of a new hold are claimed. */
    private record Claims(UUID holdId, UUID performanceId, EventOnSale event) {}

    /** What a buyer asks for. */
    public record Selection(List<String> seatIds, List<StandingRequest> standing) {}

    public record StandingRequest(String zoneId, int quantity) {}

    public record PerformanceAvailability(
            UUID performanceId,
            Instant startsAt,
            int capacity,
            int available,
            List<ZoneAvailability> zones) {}

    public record ZoneAvailability(String zoneId, int capacity, int available, boolean standing) {}

    public record Availability(EventOnSale event, List<String> takenSeatIds, List<StandingAvailability> standing) {}

    public record StandingAvailability(String zoneId, String name, int capacity, int remaining) {}
}
