package com.ticking.auth.domain;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserRepository extends JpaRepository<User, UUID> {

    /** Returns 0 if a verification link was sent less than a minute ago. */
    @Modifying
    @Query(
            value = "update users set verification_sent_at = now() where id = :id "
                    + "and (verification_sent_at is null or verification_sent_at < now() - interval '1 minute')",
            nativeQuery = true)
    int claimVerificationEmail(@Param("id") UUID id);

    /** Returns 0 if a reset link was asked for less than a minute ago. */
    @Modifying
    @Query(
            value = "update users set reset_requested_at = now() where id = :id "
                    + "and (reset_requested_at is null or reset_requested_at < now() - interval '1 minute')",
            nativeQuery = true)
    int claimResetEmail(@Param("id") UUID id);

    Optional<User> findByEmail(String email);

    Optional<User> findByGoogleSubject(String googleSubject);

    boolean existsByEmail(String email);

    /** The term must be lower case; an empty term matches everyone. */
    @Query("""
            select u from User u
            where u.email like concat('%', :term, '%') or lower(u.displayName) like concat('%', :term, '%')
            """)
    Page<User> search(@Param("term") String term, Pageable pageable);
}
