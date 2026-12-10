package com.ticking.auth.api;

import java.util.Optional;
import java.util.UUID;

/**
 * Tells the auth module which organization owns an event. Implemented by the module that owns
 * events, so auth never reads another module's tables.
 */
public interface EventOwnerResolver {

    Optional<UUID> organizationOf(UUID eventId);
}
