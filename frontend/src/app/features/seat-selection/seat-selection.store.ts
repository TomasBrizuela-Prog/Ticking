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
  HeldStanding,
  Hold,
  HoldSelection,
  Order,
  Performance,
  SeatInventory,
} from '../../core/data/models';
import {
  DataError,
  DataErrorCode,
  EVENTS_REPOSITORY,
  INVENTORY_REPOSITORY,
  ORDERS_REPOSITORY,
  VENUES_REPOSITORY,
} from '../../core/data/repositories';
import { findBestSeats } from '../../core/venue/seat-blocks';
import { generateVenue } from '../../core/venue/venue-generator';
import { VenueLayout } from '../../core/venue/venue-layout';
import { createCountdown } from '../../shared/countdown/countdown';
import { placeCount } from './seat-label';
import { SectorSummary, seatsBySector, summarize } from './sector-summaries';

export const MIN_QUANTITY = 1;
/** The purchase limit of an event that does not set one. */
export const MAX_QUANTITY = 8;

export function purchaseLimitMessage(limit: number): string {
  return `Con tu cuenta podés comprar hasta ${limit} entradas por función, contando las que ya compraste.`;
}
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

/**
 * `choosePerformance`: the event has several and none was picked. `standingOnly`: the venue has
 * no seats, so places are bought on the event page.
 */
export type LoadState = 'loading' | 'ready' | 'choosePerformance' | 'standingOnly' | 'notFound';

const EXPIRED_MESSAGE = 'Se venció tu reserva y liberamos los asientos. Elegilos de nuevo.';
const TAKEN_MESSAGE = 'Ese lugar se acaba de ocupar. Actualizamos el mapa, elegí otro.';
const QUEUE_DOWN_MESSAGE =
  'La fila virtual no está disponible. Nadie puede reservar sin turno: probá en un momento.';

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
  /** Places wanted per standing zone. */
  private readonly standingCounts = signal<ReadonlyMap<string, number>>(new Map());
  private readonly holdRequests = new Subject<HoldSelection>();
  private eventId = '';
  readonly performance = signal<Performance | null>(null);
  /** Hold requests not answered yet. */
  private waiting = 0;

  readonly loadState = signal<LoadState>('loading');
  readonly event = signal<EventSummary | null>(null);
  readonly layout = signal<VenueLayout | null>(null);
  readonly quantity = signal(2);
  readonly maxQuantity = computed(() => this.event()?.purchaseLimit ?? MAX_QUANTITY);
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
    return this.selectedIds().flatMap((seatId) => {
      const seat = layout.seats.find((candidate) => candidate.id === seatId);
      if (!seat) {
        return [];
      }
      const { sectorName, row, number, zoneId } = seat;
      return [{ seatId, sectorName, row, number, price: prices.get(zoneId) ?? 0 }];
    });
  });

  readonly selectedStanding = computed<HeldStanding[]>(() => {
    const sectors = this.layout()?.sectors ?? [];
    const prices = this.prices();
    return [...this.standingCounts()].map(([zoneId, quantity]) => ({
      zoneId,
      name: sectors.find((sector) => sector.standing && sector.zoneId === zoneId)?.name ?? '',
      quantity,
      price: prices.get(zoneId) ?? 0,
    }));
  });

  /** Seats and standing places together. */
  readonly count = computed(() =>
    placeCount({ seats: this.selectedSeats(), standing: this.selectedStanding() }),
  );

  readonly total = computed(() =>
    this.selectedStanding().reduce(
      (sum, line) => sum + line.price * line.quantity,
      this.selectedSeats().reduce((sum, seat) => sum + seat.price, 0),
    ),
  );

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
    const mine = new Set(
      [...this.selectedSeats().map((seat) => seat.sectorName)].concat(
        this.selectedStanding().map((line) => line.name),
      ),
    );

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
            status: containsMine ? 'Tus lugares están acá' : availability,
            isLow: few && !containsMine,
            standing: sector.standing,
            containsMine,
            stand: sector.stand,
          },
        ];
      })
      .sort((a, b) => a.price - b.price || a.name.localeCompare(b.name));
  });

  /** Set when the backend refused a hold because the turn in the queue is not good any more. */
  readonly turnLost = signal(false);

  constructor() {
    this.holdRequests
      .pipe(
        tap(() => {
          this.waiting++;
          this.holdPending.set(true);
        }),
        // One at a time: the server always ends with the latest selection.
        concatMap((selection) => defer(() => this.syncHold(selection))),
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
          this.quantity.update((quantity) => Math.min(quantity, this.maxQuantity()));
          this.performance.set(performance);
          const layout = generateVenue(spec);
          if (layout.seats.length === 0) {
            this.loadState.set('standingOnly');
            return;
          }
          this.layout.set(layout);
          this.inventory.set(inventory);
          // Coming back from checkout: show the seats that are still on hold.
          if (hold) {
            this.hold.set(hold);
            this.selectedIds.set(hold.seats.map((seat) => seat.seatId));
            this.standingCounts.set(
              new Map(hold.standing.map((line) => [line.zoneId, line.quantity])),
            );
            this.quantity.set(placeCount(hold));
          }
          this.loadState.set('ready');
        },
        error: () => this.loadState.set('notFound'),
      });
  }

  private loadPerformance(event: EventSummary, performanceId?: string) {
    const open = event.performances.filter((candidate) => !candidate.cancelled);
    const only = open.length === 1 ? open[0] : undefined;
    const performance = open.find((candidate) => candidate.id === performanceId) ?? only;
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
    const next = Math.min(this.maxQuantity(), Math.max(MIN_QUANTITY, quantity));
    this.quantity.set(next);
    if (this.count() <= next) {
      this.message.set('');
      return;
    }
    // Seats are dropped last: they are the ones picked one by one.
    const seats = this.selectedIds().slice(0, next);
    let left = next - seats.length;
    const standing = new Map<string, number>();
    for (const [zoneId, wanted] of this.standingCounts()) {
      const taken = Math.min(wanted, left);
      left -= taken;
      if (taken > 0) {
        standing.set(zoneId, taken);
      }
    }
    this.select(seats, standing);
  }

  toggleSeat(seatId: string): void {
    const status = this.seatStatuses().get(seatId);
    const selected = this.selectedIds();
    if (selected.includes(seatId)) {
      this.select(selected.filter((id) => id !== seatId));
    } else if (status === 'available') {
      if (this.count() >= this.quantity()) {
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

  /**
   * Standing places have no seat: the zone takes whatever is left of the quantity, or replaces
   * the whole selection when nothing is left.
   */
  selectStanding(sectorId: string): void {
    const sector = this.layout()?.sectors.find((candidate) => candidate.id === sectorId);
    if (!sector?.standing) {
      return;
    }
    const standing = new Map(this.standingCounts());
    const own = standing.get(sector.zoneId) ?? 0;
    const wanted = this.quantity() - (this.count() - own);
    if (wanted > 0) {
      this.select(this.selectedIds(), standing.set(sector.zoneId, wanted));
    } else {
      this.select([], new Map([[sector.zoneId, this.quantity()]]));
    }
  }

  removeStanding(zoneId: string): void {
    const standing = new Map(this.standingCounts());
    standing.delete(zoneId);
    this.select(this.selectedIds(), standing);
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
      this.select(
        best.map((seat) => seat.id),
        new Map(),
      );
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

  private select(seatIds: string[], standing = this.standingCounts()): void {
    this.message.set('');
    this.selectedIds.set(seatIds);
    this.standingCounts.set(standing);
    this.holdRequests.next({
      seats: seatIds,
      standing: [...standing].map(([zoneId, quantity]) => ({ zoneId, quantity })),
    });
  }

  private clearSelection(): void {
    this.selectedIds.set([]);
    this.standingCounts.set(new Map());
  }

  /** Replaces the current hold with one for the new selection, or releases it. */
  private syncHold(selection: HoldSelection): Observable<Hold | null> {
    const current = this.hold();
    if (selection.seats.length === 0 && selection.standing.length === 0) {
      return current ? this.inventories.releaseHold(current.id).pipe(map(() => null)) : of(null);
    }
    const performanceId = this.performance()?.id ?? '';
    const key = newIdempotencyKey();
    return this.inventories.createHold(this.eventId, performanceId, selection, key).pipe(
      catchError((error: unknown) => {
        const code = error instanceof DataError ? error.code : null;
        this.turnLost.set(code === 'QUEUE_REQUIRED');
        this.message.set(this.holdError(code));
        this.clearSelection();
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

  private holdError(code: DataErrorCode | null): string {
    if (code === 'PURCHASE_LIMIT') {
      return purchaseLimitMessage(this.maxQuantity());
    }
    return code === 'QUEUE_UNAVAILABLE' ? QUEUE_DOWN_MESSAGE : TAKEN_MESSAGE;
  }

  private expire(hold: Hold): void {
    this.hold.set(null);
    this.clearSelection();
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
