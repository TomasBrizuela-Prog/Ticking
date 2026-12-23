package com.ticking.auth.domain;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Refresh tokens are single use: each refresh revokes the presented token and issues a new one
 * of the same family. Presenting a used token means it leaked, so the whole family is revoked,
 * except right after it was used: two tabs sharing the cookie refresh at the same moment, and the
 * second one is given its own new token of the family instead of being signed out.
 */
@Service
public class RefreshTokenService {

    private final RefreshTokenRepository tokens;
    private final Duration lifetime;
    private final Duration reuseGrace;
    private final SecureRandom random = new SecureRandom();

    RefreshTokenService(
            RefreshTokenRepository tokens,
            @Value("${ticking.auth.refresh-token-ttl}") Duration lifetime,
            @Value("${ticking.auth.refresh-reuse-grace}") Duration reuseGrace) {
        this.tokens = tokens;
        this.lifetime = lifetime;
        this.reuseGrace = reuseGrace;
    }

    public Duration lifetime() {
        return lifetime;
    }

    /** Starts a new family, one per sign-in. */
    @Transactional
    public String issue(UUID userId) {
        return save(userId, UUID.randomUUID());
    }

    /** Exchanges a valid token for a new one. */
    // The family revocation must be committed even though the request fails.
    @Transactional(noRollbackFor = InvalidRefreshTokenException.class)
    public Rotation rotate(String rawToken) {
        RefreshToken current = find(rawToken).orElseThrow(InvalidRefreshTokenException::new);
        Instant now = Instant.now();
        if (!current.getExpiresAt().isAfter(now)) {
            tokens.revoke(current.getId(), now);
            throw new InvalidRefreshTokenException();
        }
        if (tokens.revoke(current.getId(), now) == 0 && !usedJustNow(current, now)) {
            tokens.revokeFamily(current.getFamilyId(), now);
            throw new InvalidRefreshTokenException();
        }
        return new Rotation(current.getUserId(), save(current.getUserId(), current.getFamilyId()));
    }

    /**
     * A token used a moment ago, in a family that is still alive, was most likely sent by another
     * tab at the same time. Only the time of use is kept, never the token handed out then.
     */
    private boolean usedJustNow(RefreshToken token, Instant now) {
        boolean recent = tokens.revokedAtOf(token.getId())
                .map(usedAt -> !usedAt.plus(reuseGrace).isBefore(now))
                .orElse(false);
        return recent && tokens.familyIsActive(token.getFamilyId(), now);
    }

    /** Signs out: revokes every token of the family. Unknown tokens are ignored. */
    @Transactional
    public void revoke(String rawToken) {
        find(rawToken).ifPresent(token -> tokens.revokeFamily(token.getFamilyId(), Instant.now()));
    }

    private Optional<RefreshToken> find(String rawToken) {
        return rawToken == null || rawToken.isBlank() ? Optional.empty() : tokens.findByTokenHash(hash(rawToken));
    }

    private String save(UUID userId, UUID familyId) {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String rawToken = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        tokens.save(new RefreshToken(userId, familyId, hash(rawToken), Instant.now().plus(lifetime)));
        return rawToken;
    }

    // The token is 256 random bits, so a fast hash is enough (unlike a password).
    static String hash(String rawToken) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(rawToken.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is not available", exception);
        }
    }

    public record Rotation(UUID userId, String refreshToken) {}
}
