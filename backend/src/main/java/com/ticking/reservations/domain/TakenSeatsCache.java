package com.ticking.reservations.domain;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Keeps, for a few seconds, which places of a performance are taken, so thousands of viewers
 * polling the seat map do not each read every claim from the database. It only feeds what is
 * shown: holding a seat never reads it, the database claim is the only guard. This instance
 * forgets a performance as soon as it changes one of its holds; changes made by other instances
 * show up when the time runs out.
 */
@Component
public class TakenSeatsCache {

    private final Map<UUID, Entry> entries = new ConcurrentHashMap<>();
    private final Duration lifetime;

    TakenSeatsCache(@Value("${ticking.reservations.availability-cache-ttl:1500ms}") Duration lifetime) {
        this.lifetime = lifetime;
    }

    /** A place nobody else can take. {@code holder} is the buyer of an active hold; null once it is sold. */
    public record Taken(String seatId, UUID holder, Instant expiresAt) {}

    private record Entry(Instant loadedAt, List<Taken> taken) {}

    /** The cached list if it is recent, otherwise what the loader reads now. */
    public List<Taken> taken(UUID performanceId, Supplier<List<Taken>> loader) {
        if (lifetime.isZero() || lifetime.isNegative()) {
            return loader.get();
        }
        Instant now = Instant.now();
        Entry entry = entries.get(performanceId);
        if (entry != null && entry.loadedAt().plus(lifetime).isAfter(now)) {
            return entry.taken();
        }
        // One reader per performance loads while the others wait for it.
        return entries.compute(performanceId, (id, current) -> {
            Instant again = Instant.now();
            if (current != null && current.loadedAt().plus(lifetime).isAfter(again)) {
                return current;
            }
            return new Entry(again, loader.get());
        }).taken();
    }

    /** Forgets a performance once the change that made it stale is committed. */
    public void evictAfterCommit(UUID performanceId) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCompletion(int status) {
                    entries.remove(performanceId);
                }
            });
        } else {
            entries.remove(performanceId);
        }
    }
}
