package com.ticking.orders.domain;

import com.ticking.catalog.api.EventPopularity;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** Answers the catalog's ranking with what was actually paid. */
@Component
@RequiredArgsConstructor
class SoldTickets implements EventPopularity {

    private final SalesStore sales;

    @Override
    public Map<UUID, Integer> ticketsSoldSince(Instant since) {
        return sales.soldSince(since);
    }
}
