package com.ticking.catalog.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "events")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Event {

    @Id
    private UUID id;

    @Column(name = "organization_id")
    private UUID organizationId;

    private String name;

    @Column(name = "venue_name")
    private String venueName;

    @Column(name = "starts_at")
    private Instant startsAt;

    public Event(UUID id, UUID organizationId, String name, String venueName, Instant startsAt) {
        this.id = id;
        this.organizationId = organizationId;
        this.name = name;
        this.venueName = venueName;
        this.startsAt = startsAt;
    }

    public void rename(String newName) {
        this.name = newName.strip();
    }
}
