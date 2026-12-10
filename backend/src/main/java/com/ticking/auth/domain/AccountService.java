package com.ticking.auth.domain;

import com.ticking.shared.api.ApiException;
import java.util.EnumSet;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AccountService {

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    /** Compared against when the email is unknown, so both failures take the same time. */
    private final String unusedHash;

    AccountService(UserRepository users, PasswordEncoder passwordEncoder) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.unusedHash = passwordEncoder.encode(UUID.randomUUID().toString());
    }

    /** The unique email constraint makes repeating a registration harmless: it is rejected. */
    @Transactional
    public User register(String email, String displayName, String password) {
        String normalized = User.normalizeEmail(email);
        if (users.existsByEmail(normalized)) {
            throw emailTaken();
        }
        try {
            return users.saveAndFlush(User.withPassword(
                    normalized, displayName, passwordEncoder.encode(password), EnumSet.of(Role.CUSTOMER)));
        } catch (DataIntegrityViolationException exception) {
            throw emailTaken();
        }
    }

    @Transactional(readOnly = true)
    public User authenticate(String email, String password) {
        User user = users.findByEmail(User.normalizeEmail(email)).orElse(null);
        String hash = user == null || user.getPasswordHash() == null ? unusedHash : user.getPasswordHash();
        if (!passwordEncoder.matches(password, hash) || user == null) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "The email or password is not correct.");
        }
        return user;
    }

    /**
     * Returns the account of a verified Google identity, creating it the first time. An
     * existing password account is never linked automatically: registration does not verify
     * email ownership, so linking could hand the account to whoever registered it first.
     */
    @Transactional
    public User signInWithGoogle(String subject, String email, String displayName) {
        return users.findByGoogleSubject(subject).orElseGet(() -> {
            if (users.existsByEmail(User.normalizeEmail(email))) {
                throw emailTaken();
            }
            return users.save(User.withGoogle(email, displayName, subject));
        });
    }

    @Transactional(readOnly = true)
    public User get(UUID id) {
        return users.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "This account no longer exists."));
    }

    private static ApiException emailTaken() {
        return new ApiException(HttpStatus.CONFLICT, "There is already an account with that email.");
    }
}
