import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { catchError, combineLatest, forkJoin, map, of, startWith, switchMap } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { formatWhen } from '../../core/data/format-when';
import { AvailabilityLevel, EventSummary, PerformanceAvailability } from '../../core/data/models';
import {
  DataError,
  EVENTS_REPOSITORY,
  INVENTORY_REPOSITORY,
  ORDERS_REPOSITORY,
  VENUES_REPOSITORY,
} from '../../core/data/repositories';
import { QueueAccess } from '../../core/queue/queue-access';
import { queueNote } from '../../core/queue/queue-note';
import { QUEUE_REPOSITORY, QueuedPerformance } from '../../core/queue/queue.repository';
import { generateVenue } from '../../core/venue/venue-generator';
import { VenueLayout } from '../../core/venue/venue-layout';
import { VenueSpec } from '../../core/venue/venue-spec';
import { Button } from '../../shared/button/button';
import { Poster } from '../../shared/poster/poster';
import { formatPrice } from '../../shared/price/format-price';
import { Price } from '../../shared/price/price';
import { miniMapPlan } from './mini-map-shapes';
import { availabilityLevel, buildPriceBoard, PriceCell } from './price-board';
import { StandingCard } from './standing-card';
import { MAX_QUANTITY, purchaseLimitMessage } from '../seat-selection/seat-selection.store';
import { VenueMiniMap } from './venue-mini-map';

const PERFORMANCE_STATUS = {
  available: 'Disponible',
  low: 'Últimos lugares',
  soldOut: 'Agotado',
};
const ZONE_STATUS = { available: 'Disponible', low: 'Quedan pocas', soldOut: 'Agotado' };

const TAKEN_MESSAGE = 'No quedan tantos lugares. Actualizamos la disponibilidad.';
const FAILED_MESSAGE = 'No pudimos iniciar la compra. Probá de nuevo.';

function purchaseError(error: unknown, limit: number): string {
  const code = error instanceof DataError ? error.code : null;
  if (code === 'PURCHASE_LIMIT') {
    return purchaseLimitMessage(limit);
  }
  if (code === 'QUEUE_UNAVAILABLE') {
    return 'La fila virtual no está disponible. Probá de nuevo en un momento.';
  }
  return code === 'SEAT_UNAVAILABLE' ? TAKEN_MESSAGE : FAILED_MESSAGE;
}

interface PerformanceRow {
  id: string;
  when: string;
  status: string;
  level: AvailabilityLevel;
  cancelled: boolean;
}

/**
 * Availability only lists what is on sale, so the upcoming cancelled performances are added from
 * the event: whoever bought one has to find it labelled, not gone.
 */
function performanceRows(
  event: EventSummary,
  availability: PerformanceAvailability[],
): PerformanceRow[] {
  const cancelled = new Set(
    event.performances
      .filter((item) => event.cancelled || item.cancelled)
      .filter((item) => Date.parse(item.startsAt) > Date.now())
      .map((item) => item.id),
  );
  const onSale = availability
    .filter((item) => !cancelled.has(item.performanceId))
    .map(({ performanceId, startsAt, capacity, available }) => {
      const level = availabilityLevel(available, capacity);
      const status = PERFORMANCE_STATUS[level];
      return { id: performanceId, startsAt, status, level, cancelled: false };
    });
  const gone = event.performances
    .filter((item) => cancelled.has(item.id))
    .map(({ id, startsAt }) => {
      return { id, startsAt, status: 'Cancelada', level: 'soldOut' as const, cancelled: true };
    });
  return [...onSale, ...gone]
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    .map(({ startsAt, ...row }) => ({ ...row, when: formatWhen(startsAt) }));
}

interface Loaded {
  status: 'ready';
  event: EventSummary;
  availability: PerformanceAvailability[];
  spec: VenueSpec;
  layout: VenueLayout;
  queued: QueuedPerformance[];
}

type PageState = { status: 'loading' } | { status: 'notFound' } | Loaded;

@Component({
  selector: 'app-event-detail',
  imports: [Button, NgTemplateOutlet, Poster, Price, RouterLink, StandingCard, VenueMiniMap],
  templateUrl: './event-detail.html',
  styleUrl: './event-detail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventDetail {
  /** Route parameter. */
  readonly id = input.required<string>();
  /** Query parameter: the performance to show first. */
  readonly performance = input<string>();

  private readonly events = inject(EVENTS_REPOSITORY);
  private readonly inventory = inject(INVENTORY_REPOSITORY);
  private readonly venues = inject(VENUES_REPOSITORY);
  private readonly orders = inject(ORDERS_REPOSITORY);
  private readonly auth = inject(AuthService);
  private readonly turns = inject(QueueAccess);
  private readonly queues = inject(QUEUE_REPOSITORY);
  private readonly router = inject(Router);

  /** Bumped to read the availability again. */
  private readonly reload = signal(0);
  protected readonly buying = signal(false);
  protected readonly message = signal('');
  /** The zone under the pointer or the keyboard focus, in the list or in the map. */
  protected readonly pointedZone = signal<string | null>(null);

  protected readonly page = toSignal(
    combineLatest([toObservable(this.id), toObservable(this.reload)]).pipe(
      switchMap(([id]) =>
        this.events.getById(id).pipe(
          switchMap((event) =>
            forkJoin({
              // A cancelled show has nothing on sale, and asking for it answers 404.
              availability: event.cancelled ? of([]) : this.inventory.getAvailability(id),
              spec: this.venues.getSpec(event.venueId),
              // The note is extra information: the page works without it.
              queued: this.queues.queued().pipe(catchError(() => of([]))),
            }).pipe(
              map(({ availability, spec, queued }): PageState => ({
                status: 'ready',
                queued,
                event,
                availability,
                spec,
                layout: generateVenue(spec),
              })),
            ),
          ),
          catchError(() => of<PageState>({ status: 'notFound' })),
          startWith<PageState>({ status: 'loading' }),
        ),
      ),
    ),
    { initialValue: { status: 'loading' } as PageState },
  );

  /** The last loaded show stays on screen while the availability is read again. */
  protected readonly ready = linkedSignal<PageState, Loaded | null>({
    source: this.page,
    computation: (page, previous) => {
      if (page.status === 'ready') {
        return page;
      }
      const shown = previous?.value;
      return page.status === 'loading' && shown?.event.id === this.id() ? shown : null;
    },
  });

  protected readonly performances = computed<PerformanceRow[]>(() => {
    const page = this.ready();
    return page ? performanceRows(page.event, page.availability) : [];
  });

  /** The one in the address, or else the first with places left. */
  protected readonly selectedId = linkedSignal(() => {
    const rows = this.performances();
    const asked = rows.find((row) => row.id === this.performance());
    return (asked ?? rows.find((row) => row.level !== 'soldOut') ?? rows[0])?.id ?? '';
  });

  protected readonly selected = computed(() =>
    this.performances().find((row) => row.id === this.selectedId()),
  );

  /** Of the selected performance, when it is sold through a queue. */
  protected readonly queuedPerformance = computed(() =>
    this.ready()?.queued.find((item) => item.performanceId === this.selectedId()),
  );

  protected readonly queueNote = computed(() => {
    const queued = this.queuedPerformance();
    return queued ? queueNote(queued.opensAt) : '';
  });

  protected readonly board = computed(() => {
    const page = this.ready();
    if (!page) {
      return null;
    }
    const zones = page.availability.find((item) => item.performanceId === this.selectedId())?.zones;
    return buildPriceBoard(page.spec, page.layout, page.event.zonePrices ?? [], zones ?? []);
  });

  protected readonly plan = computed(() => {
    const page = this.ready();
    return page ? miniMapPlan(page.spec, page.layout) : null;
  });

  /** Venues without a single seat are bought right here. */
  protected readonly standingOnly = computed(() => this.ready()?.layout.seats.length === 0);

  protected readonly highestPrice = computed(() =>
    Math.max(0, ...(this.ready()?.event.zonePrices ?? []).map((zone) => zone.price)),
  );

  protected status(cell: PriceCell): string {
    return ZONE_STATUS[cell.level];
  }

  protected label(cell: PriceCell): string {
    return `${cell.name}, ${formatPrice(cell.price)}, ${ZONE_STATUS[cell.level]}`;
  }

  /** A zone clicked on the map: its seats, or its card when it is standing room. */
  protected choose(zoneId: string, standing: HTMLElement): void {
    if (this.ready()?.event.cancelled) {
      return;
    }
    const board = this.board();
    if (board?.standing.some((cell) => cell.zoneId === zoneId)) {
      this.reveal(standing);
      return;
    }
    const cells = [
      ...(board?.matrix?.rows.flatMap((row) => row.cells) ?? []),
      ...(board?.blocks.flatMap((block) => block.cells) ?? []),
    ];
    if (cells.some((cell) => cell?.zoneId === zoneId && cell.level !== 'soldOut')) {
      void this.router.navigate(['/events', this.id(), 'seats'], {
        queryParams: { performance: this.selectedId(), zone: zoneId },
      });
    }
  }

  protected reveal(target: HTMLElement): void {
    target.scrollIntoView({ block: 'center' });
    target.focus({ preventScroll: true });
  }

  /** Holds standing places and goes straight to paying: there is no seat to pick. */
  protected buy(zoneId: string, quantity: number): void {
    const event = this.ready()?.event;
    const performanceId = this.selectedId();
    if (!event || this.buying()) {
      return;
    }
    if (!this.auth.user()) {
      const returnUrl = `/events/${event.id}?performance=${performanceId}`;
      void this.router.navigate(['/login'], { queryParams: { returnUrl } });
      return;
    }
    if (this.queuedPerformance() && !this.turns.isAdmitted(performanceId)) {
      this.wait(event.id, performanceId);
      return;
    }
    this.buying.set(true);
    this.message.set('');
    const selection = { seats: [], standing: [{ zoneId, quantity }] };
    this.inventory
      .createHold(event.id, performanceId, selection, crypto.randomUUID())
      .pipe(switchMap((hold) => this.orders.createOrder(hold.id)))
      .subscribe({
        next: (order) => void this.router.navigate(['/checkout', order.id]),
        error: (error: unknown) => {
          if (error instanceof DataError && error.code === 'QUEUE_REQUIRED') {
            this.wait(event.id, performanceId);
            return;
          }
          this.buying.set(false);
          this.message.set(purchaseError(error, event.purchaseLimit ?? MAX_QUANTITY));
          this.reload.update((count) => count + 1);
        },
      });
  }

  private wait(eventId: string, performanceId: string): void {
    void this.router.navigate(['/queue', eventId], {
      queryParams: { performance: performanceId },
    });
  }
}
