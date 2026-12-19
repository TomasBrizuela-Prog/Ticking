package com.ticking.queue.domain;

import com.ticking.catalog.api.EventDirectory;
import com.ticking.shared.api.ApiException;
import java.time.Instant;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/** What organizers and admins see and change of the queues, and what the public pages list. */
@Service
@RequiredArgsConstructor
public class QueueManagement {

    private final QueueSettingsStore settings;
    private final QueueLine line;
    private final EventDirectory events;

    public List<Row> all() {
        return rows(events.all());
    }

    public List<Row> ofOrganizations(Collection<UUID> organizationIds) {
        return rows(events.ofOrganizations(organizationIds));
    }

    public Row save(Change change) {
        EventDirectory.ManagedEvent event = events.all().stream()
                .filter(candidate -> candidate.id().equals(change.eventId()))
                .findFirst()
                .orElseThrow(QueueManagement::unknown);
        EventDirectory.Performance performance = event.performances().stream()
                .filter(candidate -> candidate.id().equals(change.performanceId()))
                .findFirst()
                .orElseThrow(QueueManagement::unknown);
        settings.save(new QueueSettings(
                change.performanceId(),
                change.eventId(),
                change.enabled(),
                change.opensAt(),
                change.admissionBatch(),
                change.admissionIntervalSeconds(),
                change.maxActive(),
                change.admissionTtlSeconds()));
        return row(event, performance);
    }

    public List<PublicQueue> onSale() {
        return settings.findEnabled().stream()
                .filter(queue -> events.findOnSale(queue.eventId())
                        .flatMap(event -> event.performance(queue.performanceId()))
                        .isPresent())
                .map(queue -> new PublicQueue(queue.eventId(), queue.performanceId(), queue.opensAt()))
                .toList();
    }

    private List<Row> rows(List<EventDirectory.ManagedEvent> managed) {
        Instant now = Instant.now();
        return managed.stream()
                .flatMap(event -> event.performances().stream()
                        .filter(performance -> performance.startsAt().isAfter(now))
                        .map(performance -> row(event, performance)))
                .sorted(Comparator.comparing(Row::startsAt).thenComparing(Row::eventName))
                .toList();
    }

    private Row row(EventDirectory.ManagedEvent event, EventDirectory.Performance performance) {
        QueueSettings current = settings.find(performance.id())
                .orElseGet(() -> QueueSettings.disabled(event.id(), performance.id()));
        return new Row(event.name(), performance.startsAt(), current, current.enabled() ? figures(current) : null);
    }

    /** Null while Redis is down: the settings can still be changed, to switch a queue off. */
    private QueueLine.Figures figures(QueueSettings current) {
        try {
            return line.figures(current.performanceId());
        } catch (QueueUnavailableException exception) {
            return null;
        }
    }

    private static ApiException unknown() {
        return new ApiException(HttpStatus.NOT_FOUND, "There is no performance with that id.");
    }

    public record Change(
            UUID eventId,
            UUID performanceId,
            boolean enabled,
            Instant opensAt,
            int admissionBatch,
            int admissionIntervalSeconds,
            int maxActive,
            int admissionTtlSeconds) {}

    /** {@code figures} is null when the queue is off or cannot be read. */
    public record Row(String eventName, Instant startsAt, QueueSettings settings, QueueLine.Figures figures) {}

    public record PublicQueue(UUID eventId, UUID performanceId, Instant opensAt) {}
}
