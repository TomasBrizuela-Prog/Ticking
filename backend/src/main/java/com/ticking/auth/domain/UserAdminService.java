package com.ticking.auth.domain;

import com.ticking.shared.api.ApiException;
import com.ticking.shared.api.AuditLog;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class UserAdminService {

    private final UserRepository users;
    private final AuditLog audit;

    @Transactional(readOnly = true)
    public Page<User> search(String term, int page, int size) {
        String normalized = term == null ? "" : term.strip().toLowerCase(Locale.ROOT);
        return users.search(normalized, PageRequest.of(page, size, Sort.by("email")));
    }

    /** Replaces the roles of a user. Applying the same set twice has no further effect. */
    @Transactional
    public User assignRoles(UUID userId, Set<Role> roles, UUID actingUserId) {
        User user = users.findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "There is no user with that id."));
        if (userId.equals(actingUserId) && !roles.contains(Role.ADMIN)) {
            throw new ApiException(HttpStatus.CONFLICT, "You cannot remove your own admin role.");
        }
        if (!user.getRoles().equals(roles)) {
            String change = describe(user.getRoles()) + " -> " + describe(roles);
            user.replaceRoles(roles);
            audit.record(new AuditLog.Entry(actingUserId, AuditLog.Action.ROLES_CHANGED, "user", userId, change));
        }
        return user;
    }

    private static String describe(Set<Role> roles) {
        return roles.stream().map(Role::name).sorted().collect(Collectors.joining(", "));
    }
}
