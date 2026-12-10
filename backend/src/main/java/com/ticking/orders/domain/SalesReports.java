package com.ticking.orders.domain;

import com.ticking.catalog.api.EventDirectory.ManagedEvent;
import com.ticking.venues.api.SeatMap;
import com.ticking.venues.api.VenueDirectory;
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

    @Transactional(readOnly = true)
    public Report report(List<ManagedEvent> events) {
        List<UUID> ids = events.stream().map(ManagedEvent::id).toList();
        Map<UUID, SalesStore.Money> money = sales.moneyByEvent(ids);
        List<SalesStore.SectorSales> sectorSales = sales.soldBySector(ids);
        Map<UUID, Integer> soldByEvent = sectorSales.stream()
                .collect(Collectors.groupingBy(
                        SalesStore.SectorSales::eventId, Collectors.summingInt(SalesStore.SectorSales::sold)));

        Map<String, Optional<SeatMap>> seatMaps = new HashMap<>();
        List<EventSales> perEvent = new ArrayList<>();
        // Sector figures only cover events that sold something: empty ones would bury them.
        Map<String, int[]> sectors = new LinkedHashMap<>();
        for (ManagedEvent event : events) {
            Optional<SeatMap> seatMap = event.venueId() == null
                    ? Optional.empty()
                    : seatMaps.computeIfAbsent(event.venueId(), venues::seatMap);
            Map<String, Integer> capacity = seatMap.map(SalesReports::capacityBySector).orElse(Map.of());
            int sold = soldByEvent.getOrDefault(event.id(), 0);
            SalesStore.Money collected = money.getOrDefault(event.id(), new SalesStore.Money(0, 0));
            perEvent.add(new EventSales(
                    event.id(),
                    event.name(),
                    sold,
                    capacity.values().stream().mapToInt(Integer::intValue).sum(),
                    collected.total(),
                    collected.net()));
            if (sold > 0) {
                capacity.forEach((sector, places) -> sectors.computeIfAbsent(sector, name -> new int[2])[1] += places);
                sectorSales.stream()
                        .filter(entry -> entry.eventId().equals(event.id()))
                        .forEach(entry -> sectors.computeIfAbsent(entry.sector(), name -> new int[2])[0] +=
                                entry.sold());
            }
        }
        return new Report(
                perEvent,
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

    /** {@code revenue} is what buyers paid; {@code net} leaves out the service fee. In cents. */
    public record EventSales(UUID eventId, String name, int sold, int capacity, long revenue, long net) {}

    public record Day(LocalDate date, int tickets) {}

    public record Sector(String sector, int sold, int capacity) {}

    public record Report(List<EventSales> events, List<Day> days, List<Sector> sectors) {}
}
