package com.ticking.venues.api;

import java.util.Map;

/**
 * Tells the venues which places somebody already has for a performance still to happen, so an
 * edit cannot take them away. Implemented by the module that knows the events.
 */
public interface VenueUsage {

    /** Price zone by place id; {@code *} when the zone was not recorded. */
    Map<String, String> takenPlaces(String venueId);
}
