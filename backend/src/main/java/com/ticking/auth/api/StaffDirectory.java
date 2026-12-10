package com.ticking.auth.api;

import com.ticking.auth.domain.OrganizationStore;
import com.ticking.auth.domain.Role;
import com.ticking.auth.domain.User;
import com.ticking.auth.domain.UserRepository;
import com.ticking.shared.api.ApiException;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/** Staff assignments, for the modules that own events. The caller checks ownership. */
@Component
@RequiredArgsConstructor
public class StaffDirectory {

    private final OrganizationStore organizations;
    private final UserRepository users;

    public List<Person> assignedTo(UUID eventId) {
        return organizations.staffOf(eventId).stream()
                .map(member -> new Person(member.id(), member.email(), member.displayName()))
                .toList();
    }

    /** Only accounts with the staff role can be assigned; giving that role is an admin task. */
    public void assign(UUID eventId, String email) {
        User user = users.findByEmail(User.normalizeEmail(email))
                .filter(candidate -> candidate.getRoles().contains(Role.STAFF))
                .orElseThrow(() -> new ApiException(
                        HttpStatus.UNPROCESSABLE_ENTITY, "There is no staff account with that email."));
        organizations.assignStaff(user.getId(), eventId);
    }

    public void unassign(UUID eventId, UUID userId) {
        organizations.unassignStaff(userId, eventId);
    }

    public record Person(UUID id, String email, String displayName) {}
}
