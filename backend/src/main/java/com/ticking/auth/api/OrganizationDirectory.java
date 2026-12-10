package com.ticking.auth.api;

import com.ticking.auth.domain.OrganizationStore;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** What other modules may ask about organizations. */
@Component
@RequiredArgsConstructor
public class OrganizationDirectory {

    private final OrganizationStore organizations;

    public boolean exists(UUID organizationId) {
        return organizations.exists(organizationId);
    }
}
