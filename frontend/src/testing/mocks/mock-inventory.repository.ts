import { inject, Injectable } from '@angular/core';
import { map, mergeMap, Observable } from 'rxjs';
import { generateVenue } from '../../app/core/venue/venue-generator';
import { VenueLayout } from '../../app/core/venue/venue-layout';
import {
  EventSummary,
  HeldSeat,
  HeldStanding,
  Hold,
  HoldSelection,
  PerformanceAvailability,
  PriceZone,
  SeatInventory,
} from '../../app/core/data/models';
import {
  DataError,
  EVENTS_REPOSITORY,
  InventoryRepository,
  VENUES_REPOSITORY,
} from '../../app/core/data/repositories';
import { MockDatabase } from './mock-database';
import { performanceIdOf } from './mock-events.repository';
import { MOCK_LATENCY, respond } from './mock-latency';
import { hashText } from './ticket-token';

export const HOLD_DURATION_MS = 10 * 60 * 1000;
const SOLD_PERCENTAGE = 30;
const STANDING_REMAINING = 120;
/** Events whose standing area is sold out. */
const STANDING_SOLD_OUT = new Set(['the-weeknd']);

/** Scales the venue reference prices so the cheapest zone costs the event's "from" price. */
export function priceZonesFor(event: EventSummary, layout: VenueLayout): PriceZone[] {
  if (event.zonePrices) {
    return event.zonePrices;
  }
  const cheapest = Math.min(...layout.zones.map((zone) => zone.referencePrice));
  return layout.zones.map((zone) => ({
    id: zone.id,
    name: zone.name,
    // Rounded to whole hundreds of pesos.
    price: Math.round((event.fromPrice * zone.referencePrice) / cheapest / 10_000) * 10_000,
  }));
}

@Injectable()
export class MockInventoryRepository implements InventoryRepository {
  private readonly database = inject(MockDatabase);
  private readonly venues = inject(VENUES_REPOSITORY);
  private readonly events = inject(EVENTS_REPOSITORY);
  private readonly latency = inject(MOCK_LATENCY);

  getAvailability(eventId: string): Observable<PerformanceAvailability[]> {
    return this.withVenue(eventId, (event, layout) => {
      const inventory = this.inventory(event, layout);
      const sold = new Set(inventory.soldSeatIds);
      const zones = layout.zones.map(({ id: zoneId }) => {
        const seats = layout.seats.filter((seat) => seat.zoneId === zoneId);
        const standing = inventory.standing.find((entry) => entry.zoneId === zoneId);
        return {
          zoneId,
          capacity: standing?.capacity ?? seats.length,
          available: standing?.remaining ?? seats.filter((seat) => !sold.has(seat.id)).length,
          standing: !!standing,
        };
      });
      const total = (value: (zone: (typeof zones)[number]) => number) =>
        zones.reduce((sum, zone) => sum + value(zone), 0);
      return event.performances.map(({ id, startsAt }) => ({
        performanceId: id,
        startsAt,
        capacity: total((zone) => zone.capacity),
        available: total((zone) => zone.available),
        zones,
      }));
    });
  }

  getInventory(eventId: string): Observable<SeatInventory> {
    return this.withVenue(eventId, (event, layout) => this.inventory(event, layout));
  }

  createHold(
    eventId: string,
    performanceId: string,
    selection: HoldSelection,
    idempotencyKey: string,
  ): Observable<Hold> {
    return this.withVenue(eventId, (event, layout) => {
      const existing = this.database.holds.get(this.database.holdKeys.get(idempotencyKey) ?? '');
      if (existing) {
        return existing;
      }
      const inventory = this.inventory(event, layout);
      const seats = this.describeSeats(selection.seats, inventory, layout);
      const standing = this.describeStanding(selection.standing, inventory);
      const hold: Hold = {
        id: this.database.nextId('hold'),
        eventId,
        performanceId,
        seats,
        standing,
        total: standing.reduce(
          (sum, line) => sum + line.price * line.quantity,
          seats.reduce((sum, seat) => sum + seat.price, 0),
        ),
        idempotencyKey,
        expiresAt: Date.now() + HOLD_DURATION_MS,
      };
      this.database.holds.set(hold.id, hold);
      this.database.holdKeys.set(idempotencyKey, hold.id);
      // One active hold per user and performance: the new one replaces the previous one.
      this.database.activeHolds.set(performanceId, hold.id);
      return hold;
    });
  }

  releaseHold(holdId: string): Observable<void> {
    return respond(this.latency, () => this.database.releaseHold(holdId));
  }

  getActiveHold(performanceId: string): Observable<Hold | null> {
    return respond(this.latency, () => this.database.getActiveHold(performanceId));
  }

  private withVenue<T>(
    eventId: string,
    work: (event: EventSummary, layout: VenueLayout) => T,
  ): Observable<T> {
    return this.events
      .getById(eventId)
      .pipe(
        mergeMap((event) =>
          this.venues.getSpec(event.venueId).pipe(map((spec) => work(event, generateVenue(spec)))),
        ),
      );
  }

  private inventory(event: EventSummary, layout: VenueLayout): SeatInventory {
    const bought = new Set(
      this.database
        .getTickets()
        .filter((ticket) => ticket.eventId === event.id)
        .map((ticket) => ticket.seatId),
    );
    return {
      eventId: event.id,
      performanceId: performanceIdOf(event.id),
      venueId: layout.id,
      priceZones: priceZonesFor(event, layout),
      soldSeatIds: layout.seats
        .filter(
          (seat) =>
            bought.has(seat.id) ||
            // Sample events look partly sold; a published one has only real purchases.
            (!event.zonePrices && hashText(event.id + seat.id) % 100 < SOLD_PERCENTAGE),
        )
        .map((seat) => seat.id),
      standing: layout.sectors
        .filter((sector) => sector.standing)
        .map((sector) => ({
          zoneId: sector.zoneId,
          name: sector.name,
          capacity: sector.capacity,
          remaining: STANDING_SOLD_OUT.has(event.id) ? 0 : STANDING_REMAINING,
        })),
    };
  }

  /** Validates that every requested seat can be sold and attaches its final price. */
  private describeSeats(
    seatIds: string[],
    inventory: SeatInventory,
    layout: VenueLayout,
  ): HeldSeat[] {
    const sold = new Set(inventory.soldSeatIds);
    const prices = new Map(inventory.priceZones.map((zone) => [zone.id, zone.price]));
    return seatIds.map((seatId) => {
      const seat = layout.seats.find((candidate) => candidate.id === seatId);
      if (!seat || sold.has(seatId)) {
        throw new DataError('SEAT_UNAVAILABLE');
      }
      const { sectorName, row, number, zoneId } = seat;
      return { seatId, sectorName, row, number, price: prices.get(zoneId) ?? 0 };
    });
  }

  private describeStanding(
    requests: HoldSelection['standing'],
    inventory: SeatInventory,
  ): HeldStanding[] {
    const prices = new Map(inventory.priceZones.map((zone) => [zone.id, zone.price]));
    return requests.map(({ zoneId, quantity }) => {
      const area = inventory.standing.find((entry) => entry.zoneId === zoneId);
      if (!area || quantity > area.remaining) {
        throw new DataError('SEAT_UNAVAILABLE');
      }
      return { zoneId, name: area.name, quantity, price: prices.get(zoneId) ?? 0 };
    });
  }
}
