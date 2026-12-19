package com.ticking.catalog.domain;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalTime;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.BatchSize;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "events")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Event {

    public static final int DEFAULT_PURCHASE_LIMIT = 8;

    @Id
    private UUID id;

    @Column(name = "organization_id")
    private UUID organizationId;

    private String name;

    private String category = "recitales";

    private String description = "";

    private String flyer;

    @Column(name = "venue_id")
    private String venueId;

    @Column(name = "venue_name")
    private String venueName;

    private String city;

    /** The first performance; null while a draft has no date. */
    @Column(name = "starts_at")
    private Instant startsAt;

    /** JSON describing how the public site shows the event; null uses the default design. */
    @JdbcTypeCode(SqlTypes.JSON)
    private String presentation;

    @Column(name = "doors_open")
    private LocalTime doorsOpen;

    private String address;

    @Column(name = "minimum_age")
    private Integer minimumAge;

    /** When it was first published; used to list the newest ones. */
    @Column(name = "published_at")
    private Instant publishedAt;

    @Column(name = "cancelled_at")
    private Instant cancelledAt;

    /** Tickets one account may buy for each performance. */
    @Column(name = "purchase_limit")
    private int purchaseLimit = DEFAULT_PURCHASE_LIMIT;

    @Enumerated(EnumType.STRING)
    private EventStatus status = EventStatus.DRAFT;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "event_performances", joinColumns = @JoinColumn(name = "event_id"))
    @BatchSize(size = 100)
    private Set<Performance> performances = new HashSet<>();

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "event_prices", joinColumns = @JoinColumn(name = "event_id"))
    @BatchSize(size = 100)
    private Set<ZonePrice> prices = new HashSet<>();

    public Event(UUID id, UUID organizationId, String name, String venueName, Instant startsAt) {
        this.id = id;
        this.organizationId = organizationId;
        this.name = name;
        this.venueName = venueName;
        this.startsAt = startsAt;
        if (startsAt != null) {
            this.performances.add(new Performance(UUID.randomUUID(), startsAt));
        }
    }

    public void rename(String newName) {
        this.name = newName.strip();
    }

    public void describe(String newName, String newCategory, String newDescription, String newFlyer) {
        rename(newName);
        this.category = newCategory;
        this.description = newDescription.strip();
        this.flyer = newFlyer;
    }

    public void useFlyer(String newFlyer) {
        this.flyer = newFlyer;
    }

    /** Practical information for the audience; every part is optional. */
    public void inform(LocalTime newDoorsOpen, String newAddress, Integer newMinimumAge) {
        this.doorsOpen = newDoorsOpen;
        this.address = newAddress == null || newAddress.isBlank() ? null : newAddress.strip();
        this.minimumAge = newMinimumAge;
    }

    /** The venue's name and city are copied, so listing events needs no other module. */
    public void placeAt(String newVenueId, String newVenueName, String newCity) {
        this.venueId = newVenueId;
        this.venueName = newVenueName;
        this.city = newCity;
    }

    /**
     * A performance keeps its id, and with it its sold seats, as long as its time stays. Cancelled
     * ones are history: they are never removed.
     */
    public void schedule(Collection<Instant> times) {
        performances.removeIf(performance -> !performance.isCancelled() && !times.contains(performance.startsAt()));
        times.stream()
                .filter(time -> performances.stream().noneMatch(kept -> kept.startsAt().equals(time)))
                .forEach(time -> performances.add(new Performance(UUID.randomUUID(), time)));
        refreshStart();
    }

    public void reschedule(Performance performance, Instant newStart) {
        performances.remove(performance);
        performances.add(new Performance(performance.id(), newStart));
        refreshStart();
    }

    public void cancel(Performance performance) {
        performances.remove(performance);
        performances.add(new Performance(performance.id(), performance.startsAt(), Instant.now()));
    }

    public void markCancelled() {
        cancelledAt = Instant.now();
    }

    public void limitPurchases(int limit) {
        this.purchaseLimit = limit;
    }

    private void refreshStart() {
        startsAt = performances.stream().map(Performance::startsAt).min(Instant::compareTo).orElse(null);
    }

    public void price(Collection<ZonePrice> zonePrices) {
        prices.clear();
        prices.addAll(zonePrices);
    }

    public void present(String newPresentation) {
        this.presentation = newPresentation;
    }

    public void changeStatus(EventStatus newStatus) {
        this.status = newStatus;
        if (newStatus == EventStatus.PUBLISHED && publishedAt == null) {
            publishedAt = Instant.now();
        }
    }

    /** Published and with a performance still to happen that was not cancelled. */
    public boolean isOnSaleAt(Instant moment) {
        return status == EventStatus.PUBLISHED
                && performances.stream()
                        .anyMatch(performance -> !performance.isCancelled() && performance.startsAt().isAfter(moment));
    }

    /** The public page stays while a performance, even a cancelled one, is still ahead. */
    public boolean isAnnouncedAt(Instant moment) {
        return status == EventStatus.PUBLISHED
                && performances.stream().anyMatch(performance -> performance.startsAt().isAfter(moment));
    }

    public List<Performance> sortedPerformances() {
        return performances.stream().sorted(Comparator.comparing(Performance::startsAt)).toList();
    }
}
