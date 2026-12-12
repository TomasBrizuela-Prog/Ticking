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
    private final EmailVerification verification;
    /** Compared against when the email is unknown, so both failures take the same time. */
    private final String unusedHash;

    AccountService(UserRepository users, PasswordEncoder passwordEncoder, EmailVerification verification) {
        this.users = users;
        this.verification = verification;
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
        User user;
        try {
            user = users.saveAndFlush(User.withPassword(
                    normalized, displayName, passwordEncoder.encode(password), EnumSet.of(Role.CUSTOMER)));
        } catch (DataIntegrityViolationException exception) {
            throw emailTaken();
        }
        verification.send(user.getId());
        return user;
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
     * Returns the account of a verified Google identity, creating it the first time. An account
     * with the same address is linked only if that address was verified here too: otherwise
     * whoever registered it first, without owning it, would share it with its owner.
     */
    @Transactional
    public User signInWithGoogle(String subject, String email, String displayName) {
        return users.findByGoogleSubject(subject)
                .orElseGet(() -> users.findByEmail(User.normalizeEmail(email))
                        .map(existing -> link(existing, subject))
                        .orElseGet(() -> users.save(User.withGoogle(email, displayName, subject))));
    }

    private static User link(User account, String subject) {
        if (!account.isEmailVerified() || account.getGoogleSubject() != null) {
            throw emailTaken();
        }
        account.linkGoogle(subject);
        return account;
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
