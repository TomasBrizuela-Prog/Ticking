import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  OnInit,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { formatWhen } from '../../core/data/format-when';
import { Button } from '../../shared/button/button';
import { HoloStripe } from '../../shared/holo-stripe/holo-stripe';
import { formatPrice } from '../../shared/price/format-price';
import { Price } from '../../shared/price/price';
import { StepIndicator } from '../../shared/step-indicator/step-indicator';
import { SeatMap2d } from './map-2d/seat-map-2d';
import { CameraMode, Venue3dView } from './scene/venue-3d-view';
import { seatLabel } from './seat-label';
import { MAX_QUANTITY, MIN_QUANTITY, SeatSelectionStore, SectorRow } from './seat-selection.store';
import { WEBGL_AVAILABLE } from './webgl-support';

@Component({
  selector: 'app-seat-selection-page',
  imports: [Button, HoloStripe, Price, RouterLink, SeatMap2d, StepIndicator, Venue3dView],
  providers: [SeatSelectionStore],
  templateUrl: './seat-selection-page.html',
  styleUrl: './seat-selection-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeatSelectionPage implements OnInit {
  /** Route parameter. */
  readonly id = input.required<string>();
  /** Query parameter: which performance to buy. */
  readonly performance = input<string>();

  protected readonly store = inject(SeatSelectionStore);
  private readonly router = inject(Router);
  private readonly view3d = viewChild(Venue3dView);

  protected readonly webGlAvailable = signal(inject(WEBGL_AVAILABLE));
  private readonly prefers2d = signal(false);
  protected readonly flat = computed(() => this.prefers2d() || !this.webGlAvailable());
  private readonly requestedMode = signal<CameraMode>('general');
  /** The seat view needs a numbered seat to sit in. */
  protected readonly mode = computed<CameraMode>(() =>
    this.store.viewSeatId() ? this.requestedMode() : 'general',
  );
  protected readonly paying = signal(false);

  protected readonly minQuantity = MIN_QUANTITY;
  protected readonly maxQuantity = MAX_QUANTITY;

  protected readonly seatLabels = computed(() =>
    this.store
      .selectedSeats()
      .map((seat, index) => ({ id: seat.seatId, text: seatLabel(seat, index) })),
  );

  protected readonly total = computed(() => formatPrice(this.store.total()));

  protected readonly sceneDescription = computed(() => {
    const venue = this.store.layout()?.name ?? '';
    const labels = this.seatLabels().map((seat) => seat.text);
    const mine = labels.length ? `Tus asientos: ${labels.join('; ')}.` : 'Todavía no elegiste.';
    return `${venue} en 3D. Asientos disponibles en azul noche, vendidos en gris y los tuyos tornasolados. ${mine} Para elegir con el teclado, usá la vista 2D.`;
  });

  protected readonly when = computed(() => {
    const performance = this.store.performance();
    return performance ? formatWhen(performance.startsAt) : '';
  });

  constructor() {
    effect(() => {
      if (this.store.loadState() === 'choosePerformance') {
        void this.router.navigate(['/events', this.id()], { replaceUrl: true });
      }
    });
    // Seats being paid cannot be changed: go back to their checkout.
    effect(() => {
      if (this.store.loadState() === 'ready' && this.store.hold()?.inPayment) {
        untracked(() => this.pay());
      }
    });
  }

  ngOnInit(): void {
    this.store.load(this.id(), this.performance());
  }

  protected setMode(mode: CameraMode): void {
    this.requestedMode.set(mode);
  }

  protected toggle2d(): void {
    this.prefers2d.update((value) => !value);
  }

  protected useFlatFallback(): void {
    this.webGlAvailable.set(false);
  }

  protected rotate(direction: -1 | 1): void {
    this.view3d()?.rotate(direction);
  }

  protected replayIntro(): void {
    this.requestedMode.set('general');
    this.view3d()?.replayIntro();
  }

  protected onSector(sector: SectorRow): void {
    if (sector.standing) {
      this.store.selectStanding(sector.id);
    } else {
      this.store.toggleSectorFocus(sector.id);
    }
  }

  protected pay(): void {
    if (this.paying()) {
      return;
    }
    const order = this.store.createOrder();
    if (!order) {
      return;
    }
    this.paying.set(true);
    order.subscribe({
      next: ({ id }) => void this.router.navigate(['/checkout', id]),
      error: () => {
        this.paying.set(false);
        this.store.message.set('No pudimos iniciar el pago. Elegí tus asientos de nuevo.');
      },
    });
  }
}
