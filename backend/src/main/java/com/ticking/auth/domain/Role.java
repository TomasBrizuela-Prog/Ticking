package com.ticking.auth.domain;

import static com.ticking.auth.domain.Permission.*;

import java.util.Collection;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

/**
 * The single place where roles are mapped to permissions. Every role includes what a customer
 * can do; permissions ending in "own" are further restricted by ownership checks.
 */
public enum Role {
    CUSTOMER(Set.of()),
    STAFF(Set.of(TICKET_VALIDATE)),
    PRODUCER(Set.of(
            EVENT_CREATE,
            EVENT_UPDATE_OWN,
            PERFORMANCE_MANAGE_OWN,
            PRICE_MANAGE_OWN,
            REPORT_READ_OWN,
            ORDER_READ_OWN,
            ORDER_RESEND_OWN,
            VENUE_READ,
            PAYMENT_CONNECT_OWN)),
    ADMIN(EnumSet.allOf(Permission.class));

    private static final Set<Permission> BASE =
            Set.of(EVENT_READ, ORDER_CREATE, TICKET_READ_OWN, ACCOUNT_MANAGE_OWN);

    private final Set<Permission> extra;

    Role(Set<Permission> extra) {
        this.extra = extra;
    }

    public Set<Permission> permissions() {
        EnumSet<Permission> permissions = EnumSet.copyOf(BASE);
        permissions.addAll(extra);
        return permissions;
    }

    /** Union of the permissions of several roles, as sorted authority names. */
    public static List<String> permissionsOf(Collection<Role> roles) {
        return roles.stream()
                .flatMap(role -> role.permissions().stream())
                .map(Permission::value)
                .distinct()
                .sorted()
                .toList();
    }
}
