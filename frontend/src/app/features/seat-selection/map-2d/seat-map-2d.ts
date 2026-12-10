import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Seat, VenueLayout } from '../../../core/venue/venue-layout';
import { formatPrice } from '../../../shared/price/format-price';
import { SeatStatus } from '../seat-selection.store';
import { Direction, neighbourSeat } from './seat-navigation';

const ARROWS: Record<string, Direction> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

const STATUS_LABELS: Record<SeatStatus, string> = {
  available: 'disponible',
  sold: 'vendido',
  selected: 'elegido',
};

const PADDING = 30;

/**
 * Top-down view with the same selection rules as the 3D one. It is keyboard navigable: Tab
 * enters the map, arrows move between seats and Enter or Space selects.
 */
@Component({
  selector: 'app-seat-map-2d',
  templateUrl: './seat-map-2d.html',
  styleUrl: './seat-map-2d.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeatMap2d {
  readonly layout = input.required<VenueLayout>();
  readonly seatStatuses = input.required<ReadonlyMap<string, SeatStatus>>();
  readonly prices = input.required<ReadonlyMap<string, number>>();
  readonly seatToggled = output<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly focusedId = signal<string | null>(null);

  /** Only one seat is in the tab order at a time. */
  protected readonly tabbableId = computed(
    () => this.focusedId() ?? this.layout().seats[0]?.id ?? null,
  );

  protected readonly viewBox = computed(() => {
    const { seats, stage, field, radius } = this.layout();
    const front = stage.position.z - stage.depth / 2;
    const zs = [front, ...seats.map((seat) => seat.position.z)];
    if (field) {
      zs.push(-field.radiusZ, field.radiusZ);
    }
    const top = Math.min(...zs) - PADDING;
    const height = Math.max(...zs) + PADDING - top;
    return `${-radius} ${top} ${radius * 2} ${height}`;
  });

  protected label(seat: Seat): string {
    const status = this.seatStatuses().get(seat.id) ?? 'available';
    const price = formatPrice(this.prices().get(seat.zoneId) ?? 0);
    const wheelchair = seat.wheelchair ? ', espacio para silla de ruedas' : '';
    return `${seat.sectorName}, fila ${seat.row}, asiento ${seat.number}${wheelchair}, ${price}, ${STATUS_LABELS[status]}`;
  }

  protected toggle(seat: Seat): void {
    this.focusedId.set(seat.id);
    if (this.seatStatuses().get(seat.id) !== 'sold') {
      this.seatToggled.emit(seat.id);
    }
  }

  protected onKeydown(event: KeyboardEvent, seat: Seat): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.toggle(seat);
      return;
    }
    const direction = ARROWS[event.key];
    if (!direction) {
      return;
    }
    event.preventDefault();
    const next = neighbourSeat(this.layout().seats, seat, direction);
    if (next) {
      this.focusedId.set(next.id);
      this.host.nativeElement.querySelector<SVGElement>(`[data-seat="${next.id}"]`)?.focus();
    }
  }
}
