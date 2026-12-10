package com.ticking.shared.api;

import java.time.Instant;

public record HealthResponse(String status, Instant timestamp) {
}
