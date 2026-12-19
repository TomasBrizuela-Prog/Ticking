package com.ticking.queue.domain;

import com.ticking.auth.api.VerifiedAccounts;
import com.ticking.catalog.api.EventDirectory;
import com.ticking.queue.api.PerformanceStock;
import com.ticking.shared.api.ApiException;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/** Joining, leaving and looking at the queue of a performance. */
@Service
@RequiredArgsConstructor
public class QueueService {

    private final QueueSettingsStore settings;
    private final QueueLine line;
    private final AdmissionTokens tokens;
    private final EventDirectory events;
    private final PerformanceStock stock;
    private final VerifiedAccounts accounts;

    /** One place per account: joining again answers with the same one. */
    public QueueState join(UUID userId, UUID eventId, UUID performanceId) {
        Snapshot snapshot = snapshot(eventId, performanceId);
        if (snapshot.blocked() == null) {
            if (!accounts.isVerified(userId)) {
                throw new ApiException(HttpStatus.FORBIDDEN, "Verify your e-mail before joining the queue.");
            }
            line.join(snapshot.settings(), userId);
        }
        return state(userId, snapshot, line.position(performanceId, userId));
    }

    public QueueState view(UUID userId, UUID eventId, UUID performanceId) {
        Snapshot snapshot = snapshot(eventId, performanceId);
        if (snapshot.blocked() == QueueState.Status.OPEN) {
            return state(userId, snapshot, null);
        }
        line.seen(performanceId, List.of(userId));
        return state(userId, snapshot, line.position(performanceId, userId));
    }

    /** Gives up the place or the turn. */
    public void leave(UUID userId, UUID performanceId) {
        line.leave(performanceId, userId, true);
    }

    /**
     * The state of many users of one performance, read at once. Those still connected are noted as
     * present.
     */
    public Map<UUID, QueueState> viewAll(UUID eventId, UUID performanceId, Collection<UUID> userIds) {
        Snapshot snapshot = snapshot(eventId, performanceId);
        line.seen(performanceId, userIds);
        Map<UUID, Long> positions = line.positions(performanceId);
        Map<UUID, QueueState> states = new HashMap<>();
        userIds.forEach(user -> states.put(user, state(user, snapshot, positions.get(user))));
        return states;
    }

    private Snapshot snapshot(UUID eventId, UUID performanceId) {
        QueueSettings current = settings.find(performanceId)
                .filter(found -> found.eventId().equals(eventId))
                .orElseGet(() -> QueueSettings.disabled(eventId, performanceId));
        boolean onSale = events.findOnSale(eventId)
                .flatMap(event -> event.performance(performanceId))
                .isPresent();
        if (!onSale) {
            return new Snapshot(current, QueueState.Status.CLOSED);
        }
        if (!current.enabled()) {
            return new Snapshot(current, QueueState.Status.OPEN);
        }
        return new Snapshot(
                current, stock.isSoldOut(eventId, performanceId) ? QueueState.Status.SOLD_OUT : null);
    }

    private QueueState state(UUID userId, Snapshot snapshot, Long position) {
        QueueSettings current = snapshot.settings();
        QueueState.Status blocked = snapshot.blocked();
        if (blocked == QueueState.Status.OPEN || blocked == QueueState.Status.CLOSED) {
            return of(blocked, current);
        }
        // Whoever is already in keeps their turn, even if the last seat was just sold.
        Instant end = position == null ? line.admissionEnd(current.performanceId(), userId) : null;
        if (end != null) {
            String token = tokens.issue(userId, current.performanceId(), end);
            return new QueueState(
                    QueueState.Status.ADMITTED, current.opensAt(), null, null, null, token, end, graceSeconds());
        }
        if (blocked == QueueState.Status.SOLD_OUT) {
            return of(blocked, current);
        }
        if (position == null) {
            return of(QueueState.Status.NOT_JOINED, current);
        }
        if (!current.isOpenAt(Instant.now())) {
            return of(QueueState.Status.WAITING_ROOM, current);
        }
        return new QueueState(
                QueueState.Status.WAITING,
                current.opensAt(),
                position,
                position - 1,
                current.estimatedSeconds(position),
                null,
                null,
                graceSeconds());
    }

    private QueueState of(QueueState.Status status, QueueSettings current) {
        return new QueueState(status, current.opensAt(), null, null, null, null, null, graceSeconds());
    }

    private long graceSeconds() {
        return line.grace().toSeconds();
    }

    /** What is the same for everybody. {@code blocked} is null while the line is moving. */
    private record Snapshot(QueueSettings settings, QueueState.Status blocked) {}
}
