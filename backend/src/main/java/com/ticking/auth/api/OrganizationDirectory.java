package com.ticking.auth.api;

import com.ticking.auth.domain.OrganizationStore;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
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

    public Map<UUID, String> namesOf(Collection<UUID> organizationIds) {
        return organizations.all().stream()
                .filter(organization -> organizationIds.contains(organization.id()))
                .collect(Collectors.toMap(OrganizationStore.Organization::id, OrganizationStore.Organization::name));
    }

    public List<Member> membersOf(UUID organizationId) {
        return organizations.membersOf(organizationId).stream()
                .map(member -> new Member(member.id(), member.email()))
                .toList();
    }

    public record Member(UUID userId, String email) {}
}
