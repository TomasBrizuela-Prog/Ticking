package com.ticking.auth.api;

import com.ticking.auth.domain.OrganizationService;
import com.ticking.auth.domain.OrganizationStore;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/organizations")
@PreAuthorize("hasAuthority('user:manage')")
@RequiredArgsConstructor
class AdminOrganizationController {

    private final OrganizationService service;
    private final OrganizationStore organizations;
    private final UserScope scope;

    @GetMapping
    List<OrganizationResponse> list() {
        return organizations.all().stream()
                .map(organization -> new OrganizationResponse(
                        organization.id(), organization.name(), organizations.membersOf(organization.id())))
                .toList();
    }

    @PutMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void save(@PathVariable("id") UUID id, @Valid @RequestBody NameRequest request) {
        service.save(id, request.name());
    }

    @PutMapping("/{id}/members")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void addMember(
            @PathVariable("id") UUID id,
            @Valid @RequestBody MemberRequest request,
            Authentication authentication) {
        service.addMember(id, request.email(), scope.userId(authentication));
    }

    @DeleteMapping("/{id}/members/{userId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void removeMember(@PathVariable("id") UUID id, @PathVariable("userId") UUID userId) {
        service.removeMember(id, userId);
    }

    record NameRequest(@NotBlank @Size(max = 120) String name) {}

    record MemberRequest(@NotBlank @Email String email) {}

    record OrganizationResponse(UUID id, String name, List<OrganizationStore.Member> members) {}
}
