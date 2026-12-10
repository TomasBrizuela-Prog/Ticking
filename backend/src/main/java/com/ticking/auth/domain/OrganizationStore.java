package com.ticking.auth.domain;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Organizations, their members and the events each staff member is assigned to. */
@Repository
@RequiredArgsConstructor
public class OrganizationStore {

    private final JdbcClient jdbc;

    public List<Organization> organizationsOf(UUID userId) {
        return jdbc.sql("""
                        select o.id, o.name from organizations o
                        join organization_members m on m.organization_id = o.id
                        where m.user_id = ? order by o.name
                        """)
                .param(userId)
                .query((row, index) -> new Organization(row.getObject("id", UUID.class), row.getString("name")))
                .list();
    }

    public Set<UUID> organizationIdsOf(UUID userId) {
        return organizationsOf(userId).stream().map(Organization::id).collect(Collectors.toSet());
    }

    public Set<UUID> assignedEventIds(UUID userId) {
        return Set.copyOf(jdbc.sql("select event_id from event_staff_assignments where user_id = ?")
                .param(userId)
                .query(UUID.class)
                .list());
    }

    public void createOrganization(UUID id, String name) {
        jdbc.sql("insert into organizations (id, name) values (?, ?) on conflict do nothing")
                .params(id, name)
                .update();
    }

    public void addMember(UUID organizationId, UUID userId) {
        jdbc.sql("insert into organization_members (organization_id, user_id) values (?, ?) on conflict do nothing")
                .params(organizationId, userId)
                .update();
    }

    public void assignStaff(UUID userId, UUID eventId) {
        jdbc.sql("insert into event_staff_assignments (user_id, event_id) values (?, ?) on conflict do nothing")
                .params(userId, eventId)
                .update();
    }

    public record Organization(UUID id, String name) {}
}
