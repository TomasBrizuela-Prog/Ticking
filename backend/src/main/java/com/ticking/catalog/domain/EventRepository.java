package com.ticking.catalog.domain;

import java.util.Collection;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface EventRepository extends JpaRepository<Event, UUID> {

    List<Event> findByOrganizationIdInOrderByStartsAt(Collection<UUID> organizationIds);

    List<Event> findByIdInOrderByStartsAt(Collection<UUID> ids);

    List<Event> findAllByOrderByStartsAt();

    List<Event> findByFlyerStartingWith(String prefix);

    List<Event> findByVenueId(String venueId);

    /** Locks the event until the transaction ends. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select event from Event event where event.id = :id")
    Optional<Event> findForUpdate(@Param("id") UUID id);
}
