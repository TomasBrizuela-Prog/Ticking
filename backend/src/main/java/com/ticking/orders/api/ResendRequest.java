package com.ticking.orders.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Repeating a request with the same key sends the e-mail once. */
record ResendRequest(@NotBlank @Size(max = 60) String idempotencyKey) {}
