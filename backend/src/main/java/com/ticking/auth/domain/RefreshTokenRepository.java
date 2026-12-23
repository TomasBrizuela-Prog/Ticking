package com.ticking.auth.domain;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface RefreshTokenRepository extends JpaRepository<RefreshToken, UUID> {

    Optional<RefreshToken> findByTokenHash(String tokenHash);

    /** Revokes the token only if nobody did before: returns 0 when it was already used. */
    @Modifying
    @Query("update RefreshToken t set t.revokedAt = :now where t.id = :id and t.revokedAt is null")
    int revoke(@Param("id") UUID id, @Param("now") Instant now);

    /** When the token was used, read from the database and not from what was loaded before. */
    @Query("select t.revokedAt from RefreshToken t where t.id = :id")
    Optional<Instant> revokedAtOf(@Param("id") UUID id);

    /** Whether the family still has a token that can be used: false once it was signed out or revoked. */
    @Query("select count(t) > 0 from RefreshToken t where t.familyId = :familyId and t.revokedAt is null and t.expiresAt > :now")
    boolean familyIsActive(@Param("familyId") UUID familyId, @Param("now") Instant now);

    @Modifying
    @Query("update RefreshToken t set t.revokedAt = :now where t.userId = :userId and t.revokedAt is null")
    void revokeUser(@Param("userId") UUID userId, @Param("now") Instant now);

    @Modifying
    @Query("update RefreshToken t set t.revokedAt = :now where t.familyId = :familyId and t.revokedAt is null")
    void revokeFamily(@Param("familyId") UUID familyId, @Param("now") Instant now);
}
