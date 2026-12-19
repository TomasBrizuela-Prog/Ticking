package com.ticking.catalog.domain;

import com.ticking.catalog.api.EventPopularity;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The lists of the public site. */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class PublicCatalog {

    private static final int RANKING_SIZE = 10;
    private static final int SECTION_SIZE = 20;
    private static final int FALLBACK_FEATURED = 5;
    private static final Duration RANKING_WINDOW = Duration.ofDays(14);
    private static final Duration WEEK = Duration.ofDays(7);

    private final EventSearch search;
    private final EventRepository events;
    private final FeaturedStore featured;
    private final List<EventPopularity> popularity;

    public Page find(EventSearch.Criteria criteria, EventSearch.Order order, int page, int size) {
        EventSearch.Found found = search.find(criteria, order, page, size);
        return new Page(load(found.ids()), found.total());
    }

    /** What happens in a city in the next seven days. Films have their own section. */
    public List<Event> thisWeek(String city) {
        EventSearch.Criteria criteria = new EventSearch.Criteria(
                null, city, null, null, Instant.now().plus(WEEK), null, null, false, false);
        return find(criteria, EventSearch.Order.SOONEST, 0, SECTION_SIZE).events();
    }

    public List<Event> movies() {
        EventSearch.Criteria criteria =
                new EventSearch.Criteria(null, null, null, null, null, null, null, true, false);
        return find(criteria, EventSearch.Order.SOONEST, 0, SECTION_SIZE).events();
    }

    public Map<String, Long> countByCategory() {
        return search.countByCategory();
    }

    /** The events sold the most in the last two weeks, completed with the newest ones. */
    public List<Event> mostSearched() {
        Map<UUID, Integer> sold = popularity.stream()
                .flatMap(source -> source
                        .ticketsSoldSince(Instant.now().minus(RANKING_WINDOW))
                        .entrySet()
                        .stream())
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue, Integer::sum));
        List<UUID> bestSellers = sold.entrySet().stream()
                .sorted(Map.Entry.<UUID, Integer>comparingByValue(Comparator.reverseOrder())
                        .thenComparing(Map.Entry.comparingByKey()))
                .map(Map.Entry::getKey)
                .toList();
        Set<Event> ranking = new LinkedHashSet<>(upcoming(bestSellers));
        ranking.addAll(find(EventSearch.Criteria.ANY, EventSearch.Order.NEWEST, 0, RANKING_SIZE).events());
        return ranking.stream().limit(RANKING_SIZE).toList();
    }

    /** What an admin picked for the home page; without picks, the best ranked. */
    public List<Event> featured() {
        List<Event> picked = upcoming(featured.eventIds());
        return picked.isEmpty() ? mostSearched().stream().limit(FALLBACK_FEATURED).toList() : picked;
    }

    /** Those of the ids that the public can still see, in the same order. */
    List<Event> upcoming(List<UUID> ids) {
        Instant now = Instant.now();
        return load(ids).stream()
                .filter(event -> event.isOnSaleAt(now))
                .toList();
    }

    private List<Event> load(List<UUID> ids) {
        Map<UUID, Event> found = events.findAllById(ids).stream()
                .collect(Collectors.toMap(Event::getId, Function.identity()));
        return new ArrayList<>(ids.stream().map(found::get).filter(Objects::nonNull).toList());
    }

    public record Page(List<Event> events, long total) {}
}
