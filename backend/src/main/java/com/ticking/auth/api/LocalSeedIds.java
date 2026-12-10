package com.ticking.auth.api;

import java.util.UUID;

/** Fixed ids of the local development data, shared by the seeders of different modules. */
public final class LocalSeedIds {

    public static final UUID NORTH_ORGANIZATION = UUID.fromString("10000000-0000-0000-0000-000000000001");
    public static final UUID SOUTH_ORGANIZATION = UUID.fromString("10000000-0000-0000-0000-000000000002");
    public static final UUID NORTH_EVENT = UUID.fromString("20000000-0000-0000-0000-000000000001");
    public static final UUID SOUTH_EVENT = UUID.fromString("20000000-0000-0000-0000-000000000002");

    private LocalSeedIds() {}
}
