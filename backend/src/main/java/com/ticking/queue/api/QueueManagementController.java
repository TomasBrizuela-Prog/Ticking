package com.ticking.queue.api;

import com.ticking.auth.api.UserScope;
import com.ticking.queue.domain.QueueManagement;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** Settings and figures of the queues: every event for admins, their own ones for producers. */
@RestController
@RequiredArgsConstructor
class QueueManagementController {

    private final QueueManagement queues;
    private final UserScope scope;

    @GetMapping("/api/queue-settings")
    @PreAuthorize("hasAuthority('performance:manage:own')")
    List<QueueManagement.Row> list(Authentication authentication) {
        return scope.isAdmin(authentication)
                ? queues.all()
                : queues.ofOrganizations(scope.organizationIds(authentication));
    }

    @PutMapping("/api/queue-settings/{eventId}/{performanceId}")
    @PreAuthorize("hasAuthority('performance:manage:own') and @ownership.canManageEvent(authentication, #eventId)")
    QueueManagement.Row save(
            @PathVariable("eventId") UUID eventId,
            @PathVariable("performanceId") UUID performanceId,
            @Valid @RequestBody Settings request) {
        return queues.save(new QueueManagement.Change(
                eventId,
                performanceId,
                request.enabled(),
                request.opensAt(),
                request.admissionBatch(),
                request.admissionIntervalSeconds(),
                request.maxActive(),
                request.admissionTtlSeconds()));
    }

    record Settings(
            boolean enabled,
            Instant opensAt,
            @Min(1) @Max(10_000) int admissionBatch,
            @Min(1) @Max(3600) int admissionIntervalSeconds,
            @Min(1) @Max(100_000) int maxActive,
            @Min(60) @Max(3600) int admissionTtlSeconds) {}
}
