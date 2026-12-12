import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, startWith, switchMap } from 'rxjs';
import { formatWhen } from '../../core/data/format-when';
import { EventSummary, PerformanceAvailability, PriceZone } from '../../core/data/models';
import { EVENTS_REPOSITORY, INVENTORY_REPOSITORY } from '../../core/data/repositories';
import { Button } from '../../shared/button/button';
import { Poster } from '../../shared/poster/poster';
import { Price } from '../../shared/price/price';

/** Under this share of free places a performance is running out. */
const FEW_PLACES = 0.1;

interface PerformanceRow {
  id: string;
  when: string;
  status: string;
  level: 'available' | 'low' | 'soldOut';
}

type PageState =
  | { status: 'loading' }
  | { status: 'notFound' }
  | { status: 'ready'; event: EventSummary; zones: PriceZone[]; performances: PerformanceRow[] };

function toRow({ performanceId, startsAt, capacity, available }: PerformanceAvailability) {
  const level: PerformanceRow['level'] =
    available === 0 ? 'soldOut' : available <= capacity * FEW_PLACES ? 'low' : 'available';
  const status = { soldOut: 'Agotado', low: 'Últimos lugares', available: 'Disponible' }[level];
  return { id: performanceId, when: formatWhen(startsAt), status, level };
}

/** Cheapest first. */
function byPrice(zones: PriceZone[]): PriceZone[] {
  return [...zones].sort((a, b) => a.price - b.price);
}

@Component({
  selector: 'app-event-detail',
  imports: [Button, Poster, Price, RouterLink],
  templateUrl: './event-detail.html',
  styleUrl: './event-detail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventDetail {
  /** Route parameter. */
  readonly id = input.required<string>();

  private readonly events = inject(EVENTS_REPOSITORY);
  private readonly inventory = inject(INVENTORY_REPOSITORY);

  protected readonly page = toSignal(
    toObservable(this.id).pipe(
      switchMap((id) =>
        forkJoin({
          event: this.events.getById(id),
          availability: this.inventory.getAvailability(id),
        }).pipe(
          map(({ event, availability }): PageState => ({
            status: 'ready',
            event,
            zones: byPrice(event.zonePrices ?? []),
            performances: availability.map(toRow),
          })),
          catchError(() => of<PageState>({ status: 'notFound' })),
          startWith<PageState>({ status: 'loading' }),
        ),
      ),
    ),
    { initialValue: { status: 'loading' } as PageState },
  );

  protected readonly ready = computed(() => {
    const page = this.page();
    return page.status === 'ready' ? page : null;
  });

  protected showPerformances(list: HTMLElement): void {
    list.scrollIntoView({ block: 'start' });
    list.focus({ preventScroll: true });
  }
}
