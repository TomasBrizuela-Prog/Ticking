package com.ticking.orders.domain;

import com.ticking.catalog.api.EventDirectory;
import com.ticking.catalog.api.EventDirectory.ManagedEvent;
import com.ticking.venues.api.SeatMap;
import com.ticking.venues.api.VenueDirectory;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Sales of a set of events: all of them for an admin, their own for a producer. */
@Service
@RequiredArgsConstructor
public class SalesReports {

    private static final int DAYS = 7;
    private static final ZoneId ARGENTINA = ZoneId.of("America/Argentina/Cordoba");

    private final SalesStore sales;
    private final VenueDirectory venues;

    /** One row per performance; sectors and days add all of them up. */
    @Transactional(readOnly = true)
    public Report report(List<ManagedEvent> events) {
        List<UUID> ids = events.stream().map(ManagedEvent::id).toList();
        Map<UUID, SalesStore.Money> money = sales.moneyByPerformance(ids);
        Map<UUID, List<SalesStore.SectorSales>> sold = sales.soldBySector(ids).stream()
                .collect(Collectors.groupingBy(SalesStore.SectorSales::performanceId));

        Map<String, Optional<SeatMap>> seatMaps = new HashMap<>();
        List<PerformanceSales> perPerformance = new ArrayList<>();
        // Sector figures only cover performances that sold something: empty ones would bury them.
        Map<String, int[]> sectors = new LinkedHashMap<>();
        for (ManagedEvent event : events) {
            Map<String, Integer> capacity = Optional.ofNullable(event.venueId())
                    .flatMap(venue -> seatMaps.computeIfAbsent(venue, venues::seatMap))
                    .map(SalesReports::capacityBySector)
                    .orElse(Map.of());
            for (EventDirectory.Performance performance : event.performances()) {
                List<SalesStore.SectorSales> bySector = sold.getOrDefault(performance.id(), List.of());
                SalesStore.Money collected = money.getOrDefault(performance.id(), new SalesStore.Money(0, 0, 0));
                perPerformance.add(new PerformanceSales(
                        event.id(),
                        performance.id(),
                        event.name(),
                        performance.startsAt(),
                        bySector.stream().mapToInt(SalesStore.SectorSales::sold).sum(),
                        capacity.values().stream().mapToInt(Integer::intValue).sum(),
                        collected.total(),
                        collected.fee(),
                        collected.net()));
                if (!bySector.isEmpty()) {
                    capacity.forEach(
                            (sector, places) -> sectors.computeIfAbsent(sector, name -> new int[2])[1] += places);
                    bySector.forEach(entry ->
                            sectors.computeIfAbsent(entry.sector(), name -> new int[2])[0] += entry.sold());
                }
            }
        }
        return new Report(
                perPerformance,
                lastDays(ids),
                sectors.entrySet().stream()
                        .map(entry -> new Sector(entry.getKey(), entry.getValue()[0], entry.getValue()[1]))
                        .toList());
    }

    private List<Day> lastDays(List<UUID> ids) {
        LocalDate today = LocalDate.now(ARGENTINA);
        LocalDate first = today.minusDays(DAYS - 1);
        Map<LocalDate, Integer> sold = sales.soldByDay(ids, first);
        return IntStream.range(0, DAYS)
                .mapToObj(first::plusDays)
                .map(day -> new Day(day, sold.getOrDefault(day, 0)))
                .toList();
    }

    private static Map<String, Integer> capacityBySector(SeatMap seatMap) {
        Map<String, Integer> capacity = new LinkedHashMap<>();
        seatMap.standingAreas().forEach(area -> capacity.merge(area.name(), area.capacity(), Integer::sum));
        seatMap.seats().forEach(seat -> capacity.merge(seat.sectorName(), 1, Integer::sum));
        return capacity;
    }

    /** {@code revenue} is what buyers paid, {@code fee} what TICKING kept and {@code net} what the
     * producer received before the provider's commission. In cents. */
    public record PerformanceSales(
            UUID eventId,
            UUID performanceId,
            String name,
            Instant startsAt,
            int sold,
            int capacity,
            long revenue,
            long fee,
            long net) {}

    public record Day(LocalDate date, int tickets) {}

    public record Sector(String sector, int sold, int capacity) {}

    public record Report(List<PerformanceSales> performances, List<Day> days, List<Sector> sectors) {}
}
