package com.ticking.catalog.domain;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface EventRepository extends JpaRepository<Event, UUID> {

    List<Event> findByOrganizationIdInOrderByStartsAt(Collection<UUID> organizationIds);

    List<Event> findByIdInOrderByStartsAt(Collection<UUID> ids);

    List<Event> findAllByOrderByStartsAt();

    List<Event> findByStatusOrderByStartsAt(EventStatus status);
}
