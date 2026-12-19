package com.ticking.catalog.domain;

import com.ticking.shared.api.ApiException;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** What an admin does with the hero of the home page. */
@Service
@RequiredArgsConstructor
public class HomeCuration {

    public static final int MAX_FEATURED = 6;

    private final FeaturedStore featured;
    private final PublicCatalog catalog;

    /** The picks that are still on sale. */
    @Transactional(readOnly = true)
    public List<Event> picks() {
        return catalog.upcoming(featured.eventIds());
    }

    @Transactional
    public List<Event> pick(List<UUID> eventIds) {
        if (eventIds.stream().distinct().count() != eventIds.size()) {
            throw invalid("Each event can be featured once.");
        }
        if (catalog.upcoming(eventIds).size() != eventIds.size()) {
            throw invalid("Only published events that have not happened can be featured.");
        }
        featured.replace(eventIds);
        return picks();
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, message);
    }
}
