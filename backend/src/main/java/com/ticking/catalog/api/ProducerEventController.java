package com.ticking.catalog.api;

import com.ticking.auth.api.OrganizationDirectory;
import com.ticking.auth.api.OwnershipEvaluator;
import com.ticking.auth.api.UserScope;
import com.ticking.catalog.domain.Event;
import com.ticking.catalog.domain.EventEditor;
import com.ticking.catalog.domain.EventOperations;
import com.fasterxml.jackson.annotation.JsonFormat;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import com.ticking.catalog.domain.EventRepository;
import com.ticking.shared.api.ApiException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/producer/events")
@RequiredArgsConstructor
class ProducerEventController {

    private final EventRepository events;
    private final EventEditor editor;
    private final EventOperations operations;
    private final UserScope scope;
    private final OwnershipEvaluator ownership;
    private final OrganizationDirectory organizations;

    /** A producer sees the events of their organizations; an admin sees all of them. */
    @GetMapping
    @PreAuthorize("hasAuthority('event:update:own')")
    List<EventResponse> list(Authentication authentication) {
        List<Event> found = scope.isAdmin(authentication)
                ? events.findAllByOrderByStartsAt()
                : events.findByOrganizationIdInOrderByStartsAt(scope.organizationIds(authentication));
        return found.stream().map(EventResponse::of).toList();
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('event:update:own') and @ownership.canManageEvent(authentication, #id)")
    EventDraft get(@PathVariable("id") UUID id) {
        return EventDraft.of(find(id));
    }

    /** Creates the event, or updates it if the user owns it. */
    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('event:create') and hasAuthority('event:update:own')")
    EventDraft save(
            @PathVariable("id") UUID id,
            @Valid @RequestBody EventDraft draft,
            Authentication authentication) {
        UUID organizationId = events.findById(id)
                .map(existing -> {
                    if (!ownership.canManageEvent(authentication, id)) {
                        throw new ApiException(HttpStatus.FORBIDDEN, "You do not have access to this.");
                    }
                    return existing.getOrganizationId();
                })
                .orElseGet(() -> organizationForNewEvent(draft.organizationId(), authentication));
        return EventDraft.of(editor.save(id, organizationId, draft.toChanges()));
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasAuthority('event:update:own') and @ownership.canManageEvent(authentication, #id)")
    EventResponse update(@PathVariable("id") UUID id, @Valid @RequestBody UpdateEventRequest request) {
        Event event = find(id);
        event.rename(request.name());
        return EventResponse.of(events.save(event));
    }

    /** What can no longer change because somebody already has seats. */
    @GetMapping("/{id}/locks")
    @PreAuthorize("hasAuthority('event:update:own') and @ownership.canManageEvent(authentication, #id)")
    EventEditor.Locks locks(@PathVariable("id") UUID id) {
        return editor.locksOf(find(id));
    }

    /** Cancels one performance, or the whole event when none is named. */
    @PostMapping("/{id}/cancellation")
    @PreAuthorize("hasAuthority('performance:manage:own') and @ownership.canManageEvent(authentication, #id)")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void cancel(
            @PathVariable("id") UUID id,
            @Valid @RequestBody CancellationRequest request,
            Authentication authentication) {
        if (request.performanceId() == null) {
            operations.cancelEvent(id, scope.userId(authentication));
        } else {
            operations.cancelPerformance(id, request.performanceId(), scope.userId(authentication));
        }
    }

    @PostMapping("/{id}/performances/{performanceId}/reschedule")
    @PreAuthorize("hasAuthority('performance:manage:own') and @ownership.canManageEvent(authentication, #id)")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void reschedule(
            @PathVariable("id") UUID id,
            @PathVariable("performanceId") UUID performanceId,
            @Valid @RequestBody RescheduleRequest request,
            Authentication authentication) {
        operations.reschedule(id, performanceId, request.instant(), scope.userId(authentication));
    }

    private Event find(UUID id) {
        return events.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "There is no event with that id."));
    }

    /** Producers create events for their own organizations; an admin for any. */
    private UUID organizationForNewEvent(UUID requested, Authentication authentication) {
        Set<UUID> own = scope.organizationIds(authentication);
        if (requested == null) {
            if (own.size() == 1) {
                return own.iterator().next();
            }
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "Choose the organization of the event.");
        }
        if (own.contains(requested) || (scope.isAdmin(authentication) && organizations.exists(requested))) {
            return requested;
        }
        throw new ApiException(HttpStatus.FORBIDDEN, "You do not belong to that organization.");
    }

    record UpdateEventRequest(@NotBlank @Size(max = 160) String name) {}

    record CancellationRequest(UUID performanceId) {}

    /** Date and time as they are in Argentina. */
    record RescheduleRequest(@NotNull LocalDate date, @NotNull @JsonFormat(pattern = "HH:mm") LocalTime time) {

        Instant instant() {
            return LocalDateTime.of(date, time).atZone(EventDraft.ZONE).toInstant();
        }
    }
}
