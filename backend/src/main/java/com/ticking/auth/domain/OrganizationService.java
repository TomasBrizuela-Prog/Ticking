package com.ticking.auth.domain;

import com.ticking.shared.api.ApiException;
import com.ticking.shared.api.AuditLog;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class OrganizationService {

    private final OrganizationStore organizations;
    private final UserRepository users;
    private final AuditLog audit;

    /** Creates or renames an organization. Idempotent: the id is chosen by the client. */
    @Transactional
    public void save(UUID id, String name) {
        try {
            organizations.createOrRename(id, name.strip());
        } catch (DuplicateKeyException exception) {
            throw new ApiException(HttpStatus.CONFLICT, "There is already an organization with that name.");
        }
    }

    /** Joining an organization makes the user a producer. */
    @Transactional
    public void addMember(UUID organizationId, String email, UUID actingUserId) {
        if (!organizations.exists(organizationId)) {
            throw new ApiException(HttpStatus.NOT_FOUND, "There is no organization with that id.");
        }
        User user = users.findByEmail(User.normalizeEmail(email))
                .orElseThrow(() -> new ApiException(
                        HttpStatus.UNPROCESSABLE_ENTITY, "There is no account with that email."));
        if (!user.getRoles().contains(Role.PRODUCER)) {
            user.grant(Role.PRODUCER);
            audit.record(new AuditLog.Entry(
                    actingUserId, AuditLog.Action.ROLES_CHANGED, "user", user.getId(), "Granted PRODUCER"));
        }
        organizations.addMember(organizationId, user.getId());
    }

    @Transactional
    public void removeMember(UUID organizationId, UUID userId) {
        organizations.removeMember(organizationId, userId);
    }
}
