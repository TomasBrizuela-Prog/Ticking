import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, startWith, switchMap } from 'rxjs';
import { EventSummary, PriceZone, SeatInventory } from '../../core/data/models';
import { EVENTS_REPOSITORY, INVENTORY_REPOSITORY } from '../../core/data/repositories';
import { Button } from '../../shared/button/button';
import { Poster } from '../../shared/poster/poster';
import { Price } from '../../shared/price/price';

interface ZoneRow extends PriceZone {
  soldOut: boolean;
}

type PageState =
  | { status: 'loading' }
  | { status: 'notFound' }
  | { status: 'ready'; event: EventSummary; zones: ZoneRow[] };

/** Zones cheapest first, flagging the standing areas that have no places left. */
function zoneRows(inventory: SeatInventory): ZoneRow[] {
  return [...inventory.priceZones]
    .sort((a, b) => a.price - b.price)
    .map((zone) => ({
      ...zone,
      soldOut: inventory.standing.some(
        (entry) => entry.zoneId === zone.id && entry.remaining === 0,
      ),
    }));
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
          inventory: this.inventory.getInventory(id),
        }).pipe(
          map(({ event, inventory }): PageState => ({
            status: 'ready',
            event,
            zones: zoneRows(inventory),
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
}
