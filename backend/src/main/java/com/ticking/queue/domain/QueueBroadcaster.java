package com.ticking.queue.domain;

import java.io.IOException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** The open event streams of this instance. Every turn of the pacer tells them what changed. */
@Slf4j
@Component
@RequiredArgsConstructor
public class QueueBroadcaster {

    /** The client reconnects when it ends, with a fresh access token. */
    private static final Duration STREAM_LIFE = Duration.ofMinutes(10);

    private final QueueService queue;
    private final Map<Performance, Set<Subscriber>> subscribers = new ConcurrentHashMap<>();

    public SseEmitter subscribe(UUID userId, UUID eventId, UUID performanceId) {
        QueueState state = queue.view(userId, eventId, performanceId);
        Performance performance = new Performance(eventId, performanceId);
        Subscriber subscriber = new Subscriber(userId, new SseEmitter(STREAM_LIFE.toMillis()));
        subscriber.emitter.onCompletion(() -> remove(performance, subscriber));
        subscriber.emitter.onTimeout(() -> remove(performance, subscriber));
        subscriber.emitter.onError(error -> remove(performance, subscriber));
        subscribers.computeIfAbsent(performance, key -> ConcurrentHashMap.newKeySet()).add(subscriber);
        send(performance, subscriber, state);
        return subscriber.emitter;
    }

    public void broadcast() {
        subscribers.forEach((performance, connected) -> {
            if (connected.isEmpty()) {
                return;
            }
            try {
                List<Subscriber> current = new ArrayList<>(connected);
                Map<UUID, QueueState> states = queue.viewAll(
                        performance.eventId(),
                        performance.performanceId(),
                        current.stream().map(subscriber -> subscriber.userId).collect(Collectors.toSet()));
                current.forEach(subscriber -> send(performance, subscriber, states.get(subscriber.userId)));
            } catch (QueueUnavailableException exception) {
                // Ending the stream makes the client ask again and show that the queue is down.
                connected.forEach(subscriber -> subscriber.emitter.complete());
                connected.clear();
            }
        });
    }

    /** Unchanged states are not repeated; a comment still finds out who went away. */
    private void send(Performance performance, Subscriber subscriber, QueueState state) {
        try {
            synchronized (subscriber) {
                if (state.equals(subscriber.last)) {
                    subscriber.emitter.send(SseEmitter.event().comment("alive"));
                } else {
                    subscriber.emitter.send(SseEmitter.event().name("state").data(state));
                    subscriber.last = state;
                }
            }
        } catch (IOException | IllegalStateException exception) {
            log.debug("A queue stream ended: {}", exception.getMessage());
            remove(performance, subscriber);
        }
    }

    private void remove(Performance performance, Subscriber subscriber) {
        Set<Subscriber> connected = subscribers.get(performance);
        if (connected != null) {
            connected.remove(subscriber);
        }
    }

    private record Performance(UUID eventId, UUID performanceId) {}

    private static final class Subscriber {
        private final UUID userId;
        private final SseEmitter emitter;
        private QueueState last;

        private Subscriber(UUID userId, SseEmitter emitter) {
            this.userId = userId;
            this.emitter = emitter;
        }
    }
}
