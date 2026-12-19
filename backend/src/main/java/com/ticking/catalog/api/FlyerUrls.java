package com.ticking.catalog.api;

import com.ticking.catalog.domain.FlyerImages;

/** How a stored flyer key travels: as the address the file is served at. */
final class FlyerUrls {

    static final String PREFIX = "/api/files/";
    static final String PATTERN = "/api/files/flyers/[a-f0-9]{64}\\.webp";

    private FlyerUrls() {}

    /** Null when there is no flyer, or one that is still waiting to be moved to storage. */
    static String url(String key) {
        return key == null || !key.startsWith("flyers/") ? null : PREFIX + key;
    }

    static String thumbnail(String key) {
        return url(key) == null ? null : PREFIX + FlyerImages.thumbnailKey(key);
    }

    static String key(String url) {
        return url == null ? null : url.substring(PREFIX.length());
    }
}
