package com.ticking.auth.api;

import com.ticking.auth.domain.OrganizationStore;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.stereotype.Component;

/** What the signed-in user owns. Used by other modules to restrict queries. */
@Component
@RequiredArgsConstructor
public class UserScope {

    private final OrganizationStore organizations;

    /** The subject of the access token is the user id. */
    public UUID userId(Authentication authentication) {
        return UUID.fromString(authentication.getName());
    }

    /** Admins are not limited by ownership. */
    public boolean isAdmin(Authentication authentication) {
        return authentication.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .anyMatch("ROLE_ADMIN"::equals);
    }

    public Set<UUID> organizationIds(Authentication authentication) {
        return organizations.organizationIdsOf(userId(authentication));
    }

    public Set<UUID> assignedEventIds(Authentication authentication) {
        return organizations.assignedEventIds(userId(authentication));
    }
}
