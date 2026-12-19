import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  catchError,
  concatMap,
  defer,
  forkJoin,
  map,
  Observable,
  of,
  Subject,
  switchMap,
  tap,
} from 'rxjs';
import {
  EventSummary,
  HeldSeat,
  Hold,
  Order,
  Performance,
  SeatInventory,
} from '../../core/data/models';
import {
  EVENTS_REPOSITORY,
  INVENTORY_REPOSITORY,
  ORDERS_REPOSITORY,
  VENUES_REPOSITORY,
} from '../../core/data/repositories';
import { findBestSeats } from '../../core/venue/seat-blocks';
import { generateVenue, standingSeatId } from '../../core/venue/venue-generator';
import { VenueLayout } from '../../core/venue/venue-layout';
import { createCountdown } from '../../shared/countdown/countdown';
import { SectorSummary, seatsBySector, summarize } from './sector-summaries';

export const MIN_QUANTITY = 1;
export const MAX_QUANTITY = 8;
const FEW_STANDING_PLACES = 200;

export type SeatStatus = 'available' | 'sold' | 'selected';

export interface SectorRow {
  id: string;
  name: string;
  price: number;
  status: string;
  isLow: boolean;
  standing: boolean;
  containsMine: boolean;
  /** Only in stadiums. */
  stand: string | null;
}

/** `choosePerformance`: the event has several and none was picked. */
export type LoadState = 'loading' | 'ready' | 'choosePerformance' | 'notFound';

const EXPIRED_MESSAGE = 'Se venció tu reserva y liberamos los asientos. Elegilos de nuevo.';
const TAKEN_MESSAGE = 'Ese lugar se acaba de ocupar. Actualizamos el mapa, elegí otro.';

function newIdempotencyKey(): string {
  return (
    globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

/** Selection and hold of one performance. Provided by the seat selection page. */
@Injectable()
export class SeatSelectionStore {
  private readonly events = inject(EVENTS_REPOSITORY);
  private readonly venues = inject(VENUES_REPOSITORY);
  private readonly inventories = inject(INVENTORY_REPOSITORY);
  private readonly orders = inject(ORDERS_REPOSITORY);
  private readonly destroyRef = inject(DestroyRef);

  private readonly inventory = signal<SeatInventory | null>(null);
  private readonly selectedIds = signal<string[]>([]);
  private readonly holdRequests = new Subject<string[]>();
  private eventId = '';
  readonly performance = signal<Performance | null>(null);
  /** Hold requests not answered yet. */
  private waiting = 0;

  readonly loadState = signal<LoadState>('loading');
  readonly event = signal<EventSummary | null>(null);
  readonly layout = signal<VenueLayout | null>(null);
  readonly quantity = signal(2);
  readonly hold = signal<Hold | null>(null);
  readonly holdPending = signal(false);
  readonly message = signal('');
  /** Sector the user picked in the list; "best seats" searches only there. */
  readonly focusedSectorId = signal<string | null>(null);

  readonly countdown = createCountdown(computed(() => this.hold()?.expiresAt ?? null));

  readonly prices = computed(
    () => new Map(this.inventory()?.priceZones.map((zone) => [zone.id, zone.price]) ?? []),
  );

  private readonly sold = computed(() => new Set(this.inventory()?.soldSeatIds ?? []));

  readonly seatStatuses = computed(() => {
    const sold = this.sold();
    const selected = new Set(this.selectedIds());
    return new Map<string, SeatStatus>(
      this.layout()?.seats.map((seat) => [
        seat.id,
        selected.has(seat.id) ? 'selected' : sold.has(seat.id) ? 'sold' : 'available',
      ]) ?? [],
    );
  });

  readonly selectedSeats = computed<HeldSeat[]>(() => {
    const layout = this.layout();
    if (!layout) {
      return [];
    }
    const prices = this.prices();
    return this.selectedIds().map((seatId) => {
      const seat = layout.seats.find((candidate) => candidate.id === seatId);
      if (seat) {
        const { sectorName, row, number, zoneId } = seat;
        return { seatId, sectorName, row, number, price: prices.get(zoneId) ?? 0 };
      }
      const sector = layout.sectors.find((candidate) => candidate.id === seatId.split(':')[1]);
      return {
        seatId,
        sectorName: sector?.name ?? '',
        row: null,
        number: null,
        price: prices.get(sector?.zoneId ?? '') ?? 0,
      };
    });
  });

  readonly total = computed(() => this.selectedSeats().reduce((sum, seat) => sum + seat.price, 0));

  /** The most recently picked numbered seat, used for the "from my seat" camera. */
  readonly viewSeatId = computed(() => {
    const statuses = this.seatStatuses();
    return [...this.selectedIds()].reverse().find((id) => statuses.has(id)) ?? null;
  });

  private readonly groupedSeats = computed(() => {
    const layout = this.layout();
    return layout ? seatsBySector(layout) : new Map();
  });

  /** Price and availability of every sector, sold out or not. */
  readonly summaries = computed<SectorSummary[]>(() => {
    const layout = this.layout();
    const inventory = this.inventory();
    if (!layout || !inventory) {
      return [];
    }
    const stock = {
      seats: this.groupedSeats(),
      sold: this.sold(),
      standing: new Map(inventory.standing.map((entry) => [entry.zoneId, entry.remaining])),
      prices: this.prices(),
      quantity: this.quantity(),
    };
    return layout.sectors.map((sector) => summarize(sector, stock));
  });

  /** Sectors that can still seat the whole group together, cheapest first. */
  readonly sectorRows = computed<SectorRow[]>(() => {
    const mine = new Set(this.selectedSeats().map((seat) => seat.sectorName));

    return this.summaries()
      .flatMap((sector): SectorRow[] => {
        const containsMine = mine.has(sector.name);
        if (sector.blocks === 0 && !containsMine) {
          return [];
        }
        const few = sector.standing && sector.available < FEW_STANDING_PLACES;
        const availability = sector.standing
          ? few
            ? 'Quedan pocas'
            : 'Lugares disponibles'
          : sector.blocks === 1
            ? '1 bloque disponible'
            : `${sector.blocks} bloques disponibles`;
        return [
          {
            id: sector.id,
            name: sector.name,
            price: sector.price ?? 0,
            status: containsMine ? 'Tus asientos están acá' : availability,
            isLow: few && !containsMine,
            standing: sector.standing,
            containsMine,
            stand: sector.stand,
          },
        ];
      })
      .sort((a, b) => a.price - b.price || a.name.localeCompare(b.name));
  });

  constructor() {
    this.holdRequests
      .pipe(
        tap(() => {
          this.waiting++;
          this.holdPending.set(true);
        }),
        // One at a time: the server always ends with the latest selection.
        concatMap((seatIds) => defer(() => this.syncHold(seatIds))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((hold) => {
        this.hold.set(hold);
        this.waiting--;
        this.holdPending.set(this.waiting > 0);
      });

    effect(() => {
      const hold = this.hold();
      if (this.countdown.expired() && hold && hold.expiresAt <= Date.now()) {
        untracked(() => this.expire(hold));
      }
    });
  }

  load(eventId: string, performanceId?: string): void {
    this.eventId = eventId;
    this.events
      .getById(eventId)
      .pipe(
        switchMap((event) => this.loadPerformance(event, performanceId)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (data) => {
          if (!data) {
            this.loadState.set('choosePerformance');
            return;
          }
          const { event, performance, spec, inventory, hold } = data;
          this.event.set(event);
          this.performance.set(performance);
          this.layout.set(generateVenue(spec));
          this.inventory.set(inventory);
          // Coming back from checkout: show the seats that are still on hold.
          if (hold) {
            this.hold.set(hold);
            this.selectedIds.set(hold.seats.map((seat) => seat.seatId));
            this.quantity.set(hold.seats.length);
          }
          this.loadState.set('ready');
        },
        error: () => this.loadState.set('notFound'),
      });
  }

  private loadPerformance(event: EventSummary, performanceId?: string) {
    const only = event.performances.length === 1 ? event.performances[0] : undefined;
    const performance =
      event.performances.find((candidate) => candidate.id === performanceId) ?? only;
    if (!performance) {
      return of(null);
    }
    return forkJoin({
      spec: this.venues.getSpec(event.venueId),
      inventory: this.inventories.getInventory(event.id, performance.id),
      hold: this.inventories.getActiveHold(performance.id),
    }).pipe(map((data) => ({ event, performance, ...data })));
  }

  setQuantity(quantity: number): void {
    const next = Math.min(MAX_QUANTITY, Math.max(MIN_QUANTITY, quantity));
    this.quantity.set(next);
    if (this.selectedIds().length > next) {
      this.select(this.selectedIds().slice(0, next));
    } else {
      this.message.set('');
    }
  }

  toggleSeat(seatId: string): void {
    const status = this.seatStatuses().get(seatId);
    const selected = this.selectedIds();
    if (selected.includes(seatId)) {
      this.select(selected.filter((id) => id !== seatId));
    } else if (status === 'available') {
      if (selected.length >= this.quantity()) {
        const count = this.quantity() === 1 ? '1 lugar' : `${this.quantity()} lugares`;
        this.message.set(`Ya elegiste ${count}. Quitá uno o sumá entradas para cambiar.`);
        return;
      }
      this.select([...selected, seatId]);
    }
  }

  toggleSectorFocus(sectorId: string): void {
    this.focusedSectorId.update((current) => (current === sectorId ? null : sectorId));
  }

  /** Standing places have no seat: take as many places as the quantity. */
  selectStanding(sectorId: string): void {
    const layout = this.layout();
    if (layout) {
      this.select(
        Array.from({ length: this.quantity() }, (_, index) =>
          standingSeatId(layout.id, sectorId, index + 1),
        ),
      );
    }
  }

  /** See findBestSeats for the ordering rules. */
  selectBest(): void {
    const layout = this.layout();
    if (!layout) {
      return;
    }
    const sectorId = this.focusedSectorId();
    const sector = layout.sectors.find((candidate) => candidate.id === sectorId);
    if (sector?.standing) {
      this.selectStanding(sector.id);
      return;
    }
    const best = findBestSeats({
      seats: layout.seats,
      unavailable: this.sold(),
      quantity: this.quantity(),
      prices: this.prices(),
      sectorId,
    });
    if (best) {
      this.select(best.map((seat) => seat.id));
    } else {
      this.message.set(
        `No quedan ${this.quantity()} lugares juntos ahí. Probá con menos entradas u otro sector.`,
      );
    }
  }

  createOrder(): Observable<Order> | null {
    const hold = this.hold();
    return hold && !this.holdPending() ? this.orders.createOrder(hold.id) : null;
  }

  private select(seatIds: string[]): void {
    this.message.set('');
    this.selectedIds.set(seatIds);
    this.holdRequests.next(seatIds);
  }

  /** Replaces the current hold with one for the new selection, or releases it. */
  private syncHold(seatIds: string[]): Observable<Hold | null> {
    const current = this.hold();
    if (seatIds.length === 0) {
      return current ? this.inventories.releaseHold(current.id).pipe(map(() => null)) : of(null);
    }
    const performanceId = this.performance()?.id ?? '';
    const key = newIdempotencyKey();
    return this.inventories.createHold(this.eventId, performanceId, seatIds, key).pipe(
      catchError(() => {
        this.message.set(TAKEN_MESSAGE);
        this.selectedIds.set([]);
        this.refreshInventory();
        // Nothing is selected any more, so the previous hold is given back too.
        return current
          ? this.inventories.releaseHold(current.id).pipe(
              catchError(() => of(undefined)),
              map(() => null),
            )
          : of(null);
      }),
    );
  }

  private expire(hold: Hold): void {
    this.hold.set(null);
    this.selectedIds.set([]);
    this.message.set(EXPIRED_MESSAGE);
    this.inventories.releaseHold(hold.id).subscribe(() => this.refreshInventory());
  }

  private refreshInventory(): void {
    this.inventories
      .getInventory(this.eventId, this.performance()?.id ?? '')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((inventory) => this.inventory.set(inventory));
  }
}
