package com.ticking.queue.domain;

import com.ticking.shared.api.ApiException;
import java.time.Instant;
import java.util.Arrays;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/** Checks and ends admissions. */
@Slf4j
@Service
@RequiredArgsConstructor
public class QueueAdmissions {

    private final QueueSettingsStore settings;
    private final QueueLine line;
    private final AdmissionTokens tokens;

    public void require(UUID userId, UUID performanceId, String given) {
        boolean behindQueue = settings.find(performanceId).map(QueueSettings::enabled).orElse(false);
        if (!behindQueue) {
            return;
        }
        if (given == null || given.isBlank()) {
            throw refused("This performance has a virtual queue: wait for your turn to buy.");
        }
        // Reading the line first fails closed when Redis is down.
        Instant current = line.admissionEnd(performanceId, userId);
        Instant claimed = Arrays.stream(given.split(","))
                .map(String::strip)
                .flatMap(token -> tokens.expiryOf(token, userId, performanceId).stream())
                .max(Instant::compareTo)
                .orElseThrow(() -> refused("That turn is not valid for this account and performance."));
        if (current == null || !current.equals(claimed) || !claimed.isAfter(Instant.now())) {
            throw refused("Your turn to buy has ended. Join the queue again.");
        }
    }

    /** Losing Redis here only delays the slot until the admission expires. */
    public void release(UUID userId, UUID performanceId) {
        boolean behindQueue = settings.find(performanceId).map(QueueSettings::enabled).orElse(false);
        if (!behindQueue) {
            return;
        }
        try {
            line.leave(performanceId, userId, false);
        } catch (QueueUnavailableException exception) {
            log.warn("Could not free a slot of the queue of {}", performanceId);
        }
    }

    private static ApiException refused(String detail) {
        return new ApiException(HttpStatus.FORBIDDEN, detail, "QUEUE_REQUIRED");
    }
}
