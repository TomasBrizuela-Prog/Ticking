package com.ticking.payments.api;

import com.ticking.auth.api.OrganizationDirectory;
import com.ticking.auth.api.UserScope;
import com.ticking.payments.domain.SellerConnections;
import com.ticking.shared.api.ApiException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Where the members of an organization connect its Mercado Pago account. Only members: not even
 * an admin links an account on behalf of a producer.
 */
@RestController
@RequestMapping("/api/producer/payments")
@PreAuthorize("hasAuthority('payment:connect:own')")
@RequiredArgsConstructor
class SellerController {

    private final SellerConnections connections;
    private final OrganizationDirectory organizations;
    private final UserScope scope;

    @GetMapping("/sellers")
    List<SellerResponse> sellers(Authentication authentication) {
        Set<UUID> own = scope.organizationIds(authentication);
        Map<UUID, String> names = organizations.namesOf(own);
        return own.stream()
                .map(id -> response(id, names.getOrDefault(id, "")))
                .sorted(Comparator.comparing(SellerResponse::organizationName))
                .toList();
    }

    @PostMapping("/sellers/{organizationId}/authorization")
    AuthorizationResponse authorize(
            @PathVariable("organizationId") UUID organizationId, Authentication authentication) {
        requireMember(organizationId, authentication);
        return new AuthorizationResponse(connections.startAuthorization(organizationId, scope.userId(authentication)));
    }

    /** Where the frontend hands over what Mercado Pago sent back. */
    @PostMapping("/callback")
    SellerResponse callback(@Valid @RequestBody CallbackRequest request, Authentication authentication) {
        UUID organizationId = connections.completeAuthorization(
                request.state(),
                request.code(),
                scope.userId(authentication),
                scope.organizationIds(authentication));
        return response(organizationId, organizations.namesOf(Set.of(organizationId)).get(organizationId));
    }

    @DeleteMapping("/sellers/{organizationId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void disconnect(@PathVariable("organizationId") UUID organizationId, Authentication authentication) {
        requireMember(organizationId, authentication);
        connections.disconnect(organizationId, scope.userId(authentication));
    }

    private void requireMember(UUID organizationId, Authentication authentication) {
        if (!scope.organizationIds(authentication).contains(organizationId)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "You do not belong to that organization.");
        }
    }

    private SellerResponse response(UUID organizationId, String name) {
        boolean required = connections.accountRequired();
        return connections.find(organizationId)
                .map(connection -> new SellerResponse(
                        organizationId,
                        name,
                        connection.status().name().toLowerCase(Locale.ROOT),
                        connection.mpUserId(),
                        connection.connectedAt(),
                        connection.expiresAt(),
                        required))
                .orElseGet(() ->
                        new SellerResponse(organizationId, name, "not_connected", null, null, null, required));
    }

    record CallbackRequest(@NotBlank @Size(max = 500) String code, @NotBlank @Size(max = 500) String state) {}

    record AuthorizationResponse(String url) {}

    /** {@code accountRequired} is false when payments are simulated. Tokens never leave the backend. */
    record SellerResponse(
            UUID organizationId,
            String organizationName,
            String status,
            String mpUserId,
            Instant connectedAt,
            Instant expiresAt,
            boolean accountRequired) {}
}
