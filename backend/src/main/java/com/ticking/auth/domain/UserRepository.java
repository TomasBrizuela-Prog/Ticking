package com.ticking.auth.domain;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserRepository extends JpaRepository<User, UUID> {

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
