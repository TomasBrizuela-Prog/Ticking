package com.ticking.catalog.domain;

import java.sql.Timestamp;
import java.text.Normalizer;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Finds what the public site can show: published events with a performance that has not started.
 * Every query goes through the same conditions, so a finished event shows up nowhere.
 */
@Repository
@RequiredArgsConstructor
public class EventSearch {

    /** The final price of the cheapest zone, as {@link ZonePrice#finalPrice} computes it. */
    private static final String FROM_PRICE =
            "(select min((p.base_price * 11 + 500) / 1000 * 100) from event_prices p where p.event_id = e.id)";

    private static final String IS_MOVIE = "jsonb_exists(coalesce(e.presentation, '{}'::jsonb), 'movie')";

    private final JdbcClient jdbc;

    /** The ids of one page of results, in order, and how many there are in total. */
    public Found find(Criteria criteria, Order order, int page, int size) {
        Map<String, Object> params = new HashMap<>();
        String where = where(criteria, params);
        long total = jdbc.sql("select count(*) from events e " + where)
                .params(params)
                .query(Long.class)
                .single();
        params.put("limit", size);
        params.put("offset", (long) page * size);
        String sort = order == Order.NEWEST
                ? "e.published_at desc nulls last, next_start, e.id"
                : "next_start, e.name, e.id";
        List<UUID> ids = jdbc.sql("select e.id, (select min(n.starts_at) from event_performances n "
                        + "where n.event_id = e.id and n.starts_at > :now "
                        + "and n.cancelled_at is null) as next_start from events e "
                        + where + " order by " + sort + " limit :limit offset :offset")
                .params(params)
                .query((row, index) -> row.getObject("id", UUID.class))
                .list();
        return new Found(ids, total);
    }

    /** How many upcoming events each category has. */
    public Map<String, Long> countByCategory() {
        Map<String, Object> params = new HashMap<>();
        String where = where(Criteria.ANY, params);
        Map<String, Long> counts = new LinkedHashMap<>();
        jdbc.sql("select e.category, count(*) as total from events e " + where + " group by e.category")
                .params(params)
                .query((row, index) -> counts.put(row.getString("category"), row.getLong("total")))
                .list();
        return counts;
    }

    private static String where(Criteria criteria, Map<String, Object> params) {
        params.put("now", Timestamp.from(Instant.now()));
        List<String> conditions = new ArrayList<>(List.of("e.status = 'PUBLISHED'"));
        StringBuilder upcoming = new StringBuilder(
                "exists (select 1 from event_performances f where f.event_id = e.id and f.starts_at > :now"
                        + " and f.cancelled_at is null");
        if (criteria.from() != null) {
            upcoming.append(" and f.starts_at >= :from");
            params.put("from", Timestamp.from(criteria.from()));
        }
        if (criteria.until() != null) {
            upcoming.append(" and f.starts_at < :until");
            params.put("until", Timestamp.from(criteria.until()));
        }
        conditions.add(upcoming.append(")").toString());
        if (criteria.city() != null) {
            conditions.add("e.city = :city");
            params.put("city", criteria.city());
        }
        if (criteria.category() != null) {
            conditions.add("e.category = :category");
            params.put("category", criteria.category());
        }
        if (criteria.minPrice() != null) {
            conditions.add(FROM_PRICE + " >= :minPrice");
            params.put("minPrice", criteria.minPrice());
        }
        if (criteria.maxPrice() != null) {
            conditions.add(FROM_PRICE + " <= :maxPrice");
            params.put("maxPrice", criteria.maxPrice());
        }
        if (criteria.movies() != null) {
            conditions.add((criteria.movies() ? "" : "not ") + IS_MOVIE);
        }
        if (criteria.organizersOnly()) {
            conditions.add("e.presentation is null");
        }
        addWords(criteria.text(), conditions, params);
        return "where " + String.join(" and ", conditions);
    }

    /** Every word must appear in the name or the place, with or without accents. */
    private static void addWords(String text, List<String> conditions, Map<String, Object> params) {
        if (text == null || text.isBlank()) {
            return;
        }
        String searched = "translate(lower(e.name || ' ' || coalesce(e.venue_name, '') || ' ' "
                + "|| coalesce(e.city, '') || ' ' || coalesce(e.presentation ->> 'shortName', '')), "
                + "'áéíóúüñ', 'aeiouun')";
        String[] words = Normalizer.normalize(text.strip().toLowerCase(Locale.ROOT), Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .split("\\s+");
        for (int index = 0; index < words.length; index++) {
            conditions.add("strpos(" + searched + ", :word" + index + ") > 0");
            params.put("word" + index, words[index]);
        }
    }

    public enum Order {
        SOONEST,
        NEWEST
    }

    /** Null means "do not filter by this". {@code until} is excluded. */
    public record Criteria(
            String text,
            String city,
            String category,
            Instant from,
            Instant until,
            Long minPrice,
            Long maxPrice,
            Boolean movies,
            boolean organizersOnly) {

        public static final Criteria ANY = new Criteria(null, null, null, null, null, null, null, null, false);
    }

    public record Found(List<UUID> ids, long total) {}
}
