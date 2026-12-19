package com.ticking.auth.api;

import com.ticking.auth.domain.User;
import com.ticking.auth.domain.UserRepository;
import java.util.Collection;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** What other modules may ask about accounts. */
@Component
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class AccountDirectory {

    private final UserRepository users;

    /** The account that has proven it reads that address, if there is one. */
    public Optional<UUID> verifiedIdOf(String email) {
        return users.findByEmail(User.normalizeEmail(email))
                .filter(User::isEmailVerified)
                .map(User::getId);
    }

    public Optional<String> emailOf(UUID userId) {
        return users.findById(userId).map(User::getEmail);
    }

    public Map<UUID, String> emailsOf(Collection<UUID> userIds) {
        return users.findAllById(userIds).stream().collect(Collectors.toMap(User::getId, User::getEmail));
    }
}
