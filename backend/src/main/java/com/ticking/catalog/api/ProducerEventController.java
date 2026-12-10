package com.ticking.catalog.api;

import com.ticking.auth.api.UserScope;
import com.ticking.catalog.domain.Event;
import com.ticking.catalog.domain.EventRepository;
import com.ticking.shared.api.ApiException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/producer/events")
@RequiredArgsConstructor
class ProducerEventController {

    private final EventRepository events;
    private final UserScope scope;

    /** A producer sees the events of their organizations; an admin sees all of them. */
    @GetMapping
    @PreAuthorize("hasAuthority('event:update:own')")
    List<EventResponse> list(Authentication authentication) {
        List<Event> found = scope.isAdmin(authentication)
                ? events.findAllByOrderByStartsAt()
                : events.findByOrganizationIdInOrderByStartsAt(scope.organizationIds(authentication));
        return found.stream().map(EventResponse::of).toList();
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasAuthority('event:update:own') and @ownership.canManageEvent(authentication, #id)")
    EventResponse update(@PathVariable("id") UUID id, @Valid @RequestBody UpdateEventRequest request) {
        Event event = events.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "There is no event with that id."));
        event.rename(request.name());
        return EventResponse.of(events.save(event));
    }

    record UpdateEventRequest(@NotBlank @Size(max = 160) String name) {}
}
