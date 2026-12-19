package com.ticking.catalog.domain;

import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/** The events picked for the home page, in the order they are shown. */
@Repository
@RequiredArgsConstructor
public class FeaturedStore {

    private final JdbcClient jdbc;

    public List<UUID> eventIds() {
        return jdbc.sql("select event_id from featured_events order by position")
                .query(UUID.class)
                .list();
    }

    /** Replaces the whole list, so saving it twice leaves the same list. */
    @Transactional
    public void replace(List<UUID> eventIds) {
        // Two admins saving at once take turns instead of clashing on a position.
        jdbc.sql("lock table featured_events in exclusive mode").update();
        jdbc.sql("delete from featured_events").update();
        for (int position = 0; position < eventIds.size(); position++) {
            jdbc.sql("insert into featured_events (event_id, position) values (?, ?)")
                    .params(eventIds.get(position), position)
                    .update();
        }
    }
}
