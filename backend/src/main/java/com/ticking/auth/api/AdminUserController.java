package com.ticking.auth.api;

import com.ticking.auth.domain.Role;
import com.ticking.auth.domain.User;
import com.ticking.auth.domain.UserAdminService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/users")
@RequiredArgsConstructor
class AdminUserController {

    private final UserAdminService users;
    private final UserScope scope;

    @GetMapping
    @PreAuthorize("hasAuthority('user:manage')")
    UserPage list(
            @RequestParam(name = "search", defaultValue = "") String search,
            @RequestParam(name = "page", defaultValue = "0") @Min(0) int page,
            @RequestParam(name = "size", defaultValue = "20") @Min(1) @Max(100) int size) {
        Page<User> found = users.search(search, page, size);
        return new UserPage(
                found.map(AdminUserResponse::of).getContent(), page, size, found.getTotalElements());
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasAuthority('role:assign')")
    AdminUserResponse assignRoles(
            @PathVariable("id") UUID id,
            @Valid @RequestBody RolesRequest request,
            Authentication authentication) {
        return AdminUserResponse.of(users.assignRoles(id, request.roles(), scope.userId(authentication)));
    }

    record RolesRequest(@NotEmpty Set<@NotNull Role> roles) {}

    record UserPage(List<AdminUserResponse> items, int page, int size, long total) {}

    record AdminUserResponse(UUID id, String email, String displayName, List<String> roles, Instant createdAt) {

        static AdminUserResponse of(User user) {
            return new AdminUserResponse(
                    user.getId(),
                    user.getEmail(),
                    user.getDisplayName(),
                    user.getRoles().stream().map(Role::name).sorted().toList(),
                    user.getCreatedAt());
        }
    }
}
