package com.ticking.catalog.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

/** Price of one zone of the venue. The base price is in cents and excludes the service fee. */
@Embeddable
public record ZonePrice(
        @Column(name = "zone_id") String zoneId,
        @Column(name = "zone_name") String zoneName,
        @Column(name = "base_price") long basePrice) {

    /** What the buyer pays: the base price plus 10% service fee, rounded to whole pesos. */
    public long finalPrice() {
        return (basePrice * 11 + 500) / 1000 * 100;
    }
}
