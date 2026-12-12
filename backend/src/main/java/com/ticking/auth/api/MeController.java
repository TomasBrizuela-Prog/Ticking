package com.ticking.auth.api;

import com.ticking.auth.domain.AccountService;
import com.ticking.auth.domain.OrganizationStore;
import com.ticking.auth.domain.Role;
import com.ticking.auth.domain.User;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/me")
@RequiredArgsConstructor
class MeController {

    private final AccountService accounts;
    private final OrganizationStore organizations;
    private final UserScope scope;

    @GetMapping
    @PreAuthorize("hasAuthority('account:manage:own')")
    MeResponse me(Authentication authentication) {
        User user = accounts.get(scope.userId(authentication));
        return new MeResponse(
                user.getId(),
                user.getEmail(),
                user.getDisplayName(),
                user.isEmailVerified(),
                user.getRoles().stream().map(Role::name).sorted().toList(),
                Role.permissionsOf(user.getRoles()),
                organizations.organizationsOf(user.getId()));
    }

    record MeResponse(
            UUID id,
            String email,
            String displayName,
            boolean emailVerified,
            List<String> roles,
            List<String> permissions,
            List<OrganizationStore.Organization> organizations) {}
}
