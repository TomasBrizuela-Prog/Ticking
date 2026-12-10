package com.ticking.venues.domain;

import com.fasterxml.jackson.databind.JsonNode;

/** A venue and the spec its layout is generated from. */
public record Venue(String id, String name, String city, JsonNode spec) {}
