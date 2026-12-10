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

    public List<Organization> all() {
        return jdbc.sql("select id, name from organizations order by name")
                .query((row, index) -> new Organization(row.getObject("id", UUID.class), row.getString("name")))
                .list();
    }

    public boolean exists(UUID id) {
        return jdbc.sql("select count(*) from organizations where id = ?")
                        .param(id)
                        .query(Long.class)
                        .single()
                > 0;
    }

    public void createOrRename(UUID id, String name) {
        jdbc.sql("""
                        insert into organizations (id, name) values (?, ?)
                        on conflict (id) do update set name = excluded.name
                        """)
                .params(id, name)
                .update();
    }

    public List<Member> membersOf(UUID organizationId) {
        return members("""
                select u.id, u.email, u.display_name from users u
                join organization_members m on m.user_id = u.id
                where m.organization_id = ? order by u.display_name
                """, organizationId);
    }

    public List<Member> staffOf(UUID eventId) {
        return members("""
                select u.id, u.email, u.display_name from users u
                join event_staff_assignments a on a.user_id = u.id
                where a.event_id = ? order by u.display_name
                """, eventId);
    }

    public void removeMember(UUID organizationId, UUID userId) {
        jdbc.sql("delete from organization_members where organization_id = ? and user_id = ?")
                .params(organizationId, userId)
                .update();
    }

    public void unassignStaff(UUID userId, UUID eventId) {
        jdbc.sql("delete from event_staff_assignments where user_id = ? and event_id = ?")
                .params(userId, eventId)
                .update();
    }

    private List<Member> members(String query, UUID id) {
        return jdbc.sql(query)
                .param(id)
                .query((row, index) -> new Member(
                        row.getObject("id", UUID.class), row.getString("email"), row.getString("display_name")))
                .list();
    }

    public record Organization(UUID id, String name) {}

    public record Member(UUID id, String email, String displayName) {}
}
