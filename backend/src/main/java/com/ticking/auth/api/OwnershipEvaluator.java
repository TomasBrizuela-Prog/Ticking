package com.ticking.auth.api;

import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;

/**
 * Ownership rules for method security, e.g.
 * {@code @PreAuthorize("hasAuthority('event:update:own') and @ownership.canManageEvent(authentication, #id)")}.
 * A permission says what a user may do; this says on which resources.
 */
@Component("ownership")
@RequiredArgsConstructor
public class OwnershipEvaluator {

    private final UserScope scope;
    private final EventOwnerResolver events;

    /** Producers manage only the events of their organizations. Unknown events are denied. */
    public boolean canManageEvent(Authentication authentication, UUID eventId) {
        return scope.isAdmin(authentication)
                || events.organizationOf(eventId)
                        .map(scope.organizationIds(authentication)::contains)
                        .orElse(false);
    }

    /** Staff validate tickets only at the events they are assigned to. */
    public boolean canValidateEvent(Authentication authentication, UUID eventId) {
        return scope.isAdmin(authentication) || scope.assignedEventIds(authentication).contains(eventId);
    }
}
