package com.ticking.payments.api;

import java.util.UUID;

/** What happens to a seller's connection. Published inside the transaction that does it. */
public final class SellerEvents {

    private SellerEvents() {}

    /** The connection stopped working: nothing can be sold until it is connected again. */
    public record ConnectionBroken(UUID organizationId) {}
}
