package com.ticking.catalog.api;

import com.ticking.auth.api.UserScope;
import com.ticking.catalog.domain.Event;
import com.ticking.catalog.domain.EventRepository;
import com.ticking.shared.api.ApiException;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/staff/events")
@RequiredArgsConstructor
class StaffEventController {

    private final EventRepository events;
    private final UserScope scope;

    /** The events whose door the user can work. */
    @GetMapping
    @PreAuthorize("hasAuthority('ticket:validate')")
    List<EventResponse> assigned(Authentication authentication) {
        List<Event> found = scope.isAdmin(authentication)
                ? events.findAllByOrderByStartsAt()
                : events.findByIdInOrderByStartsAt(scope.assignedEventIds(authentication));
        return found.stream().map(EventResponse::of).toList();
    }

    @GetMapping("/{eventId}")
    @PreAuthorize("hasAuthority('ticket:validate') and @ownership.canValidateEvent(authentication, #eventId)")
    EventResponse get(@PathVariable("eventId") UUID eventId) {
        return events.findById(eventId)
                .map(EventResponse::of)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "There is no event with that id."));
    }
}
