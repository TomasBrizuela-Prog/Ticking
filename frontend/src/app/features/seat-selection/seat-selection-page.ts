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
import { NgTemplateOutlet } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { formatWhen } from '../../core/data/format-when';
import { AdmissionBanner } from '../../shared/admission-banner/admission-banner';
import { Button } from '../../shared/button/button';
import { HoloStripe } from '../../shared/holo-stripe/holo-stripe';
import { formatPrice } from '../../shared/price/format-price';
import { Price } from '../../shared/price/price';
import { StepIndicator } from '../../shared/step-indicator/step-indicator';
import { SeatMap2d } from './map-2d/seat-map-2d';
import { StadiumMap2d } from './map-2d/stadium-map-2d';
import { availabilityText, NightVenueView, NightView } from './scene/night/night-venue-view';
import { CameraMode, Venue3dView } from './scene/venue-3d-view';
import { seatLabel, standingLabel } from './seat-label';
import { SectionCard } from './section-card';
import { MIN_QUANTITY, SeatSelectionStore, SectorRow } from './seat-selection.store';
import { WEBGL_AVAILABLE } from './webgl-support';

@Component({
  selector: 'app-seat-selection-page',
  imports: [
    AdmissionBanner,
    Button,
    HoloStripe,
    NightVenueView,
    NgTemplateOutlet,
    Price,
    RouterLink,
    SeatMap2d,
    SectionCard,
    StadiumMap2d,
    StepIndicator,
    Venue3dView,
  ],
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
  /** Query parameter: the price zone picked on the event page. */
  readonly zone = input<string>();

  protected readonly store = inject(SeatSelectionStore);
  private readonly router = inject(Router);
  private readonly view3d = viewChild(Venue3dView);
  private readonly nightView = viewChild(NightVenueView);

  protected readonly webGlAvailable = signal(inject(WEBGL_AVAILABLE));
  private readonly prefers2d = signal(false);
  protected readonly flat = computed(() => this.prefers2d() || !this.webGlAvailable());
  private readonly requestedMode = signal<CameraMode>('general');
  /** The seat view needs a numbered seat to sit in. */
  protected readonly mode = computed<CameraMode>(() =>
    this.store.viewSeatId() ? this.requestedMode() : 'general',
  );
  protected readonly paying = signal(false);

  /** Venues with a model of their own are walked section by section. */
  protected readonly stadium = computed(() => !!this.store.layout()?.stadium);
  private readonly requestedView = signal<NightView>('overview');
  /** Without a focused sector there is only the overview. */
  protected readonly stadiumView = computed<NightView>(() =>
    this.store.focusedSectorId() ? this.requestedView() : 'overview',
  );
  /** Sector under the pointer or the keyboard focus in the list. */
  protected readonly listedId = signal<string | null>(null);

  protected readonly focusedSector = computed(() => {
    const id = this.store.focusedSectorId();
    const summary = this.store.summaries().find((entry) => entry.id === id);
    return summary ? { ...summary, availability: availabilityText(summary) } : null;
  });

  /** The list of a stadium, grouped by stand with the field first. */
  protected readonly stands = computed(() => {
    const stadium = this.store.layout()?.stadium;
    const rows = this.store.sectorRows();
    if (!stadium) {
      return [];
    }
    return [
      { name: 'Campo', sectors: rows.filter((row) => row.stand === null) },
      ...stadium.stands.map((stand) => ({
        name: stand.name,
        sectors: rows.filter((row) => row.stand === stand.id),
      })),
    ].filter((group) => group.sectors.length > 0);
  });

  protected readonly minQuantity = MIN_QUANTITY;

  /** The summary chips: standing zones by quantity, then each seat. */
  protected readonly chips = computed(() => [
    ...this.store.selectedStanding().map((line) => ({
      id: line.zoneId,
      text: standingLabel(line),
      remove: () => this.store.removeStanding(line.zoneId),
    })),
    ...this.store.selectedSeats().map((seat) => ({
      id: seat.seatId,
      text: seatLabel(seat),
      remove: () => this.store.toggleSeat(seat.seatId),
    })),
  ]);

  protected readonly total = computed(() => formatPrice(this.store.total()));

  protected readonly sceneDescription = computed(() => {
    const venue = this.store.layout()?.name ?? '';
    const labels = this.chips().map((chip) => chip.text);
    const mine = labels.length ? `Tus lugares: ${labels.join('; ')}.` : 'Todavía no elegiste.';
    if (this.stadium()) {
      return `${venue} de noche, en 3D. Elegí un sector en la lista o tocándolo. ${mine} Para elegir asientos con el teclado, usá la vista 2D.`;
    }
    return `${venue} en 3D. Asientos disponibles en azul noche, vendidos en gris y los tuyos tornasolados. ${mine} Para elegir con el teclado, usá la vista 2D.`;
  });

  protected readonly when = computed(() => {
    const performance = this.store.performance();
    return performance ? formatWhen(performance.startsAt) : '';
  });

  constructor() {
    effect(() => {
      const state = this.store.loadState();
      if (state === 'choosePerformance' || state === 'standingOnly') {
        void this.router.navigate(['/events', this.id()], { replaceUrl: true });
      }
    });
    // Coming from a price on the event page: open the section of that zone with most room.
    let zoneOpened = false;
    effect(() => {
      const zone = this.zone();
      if (zoneOpened || !zone || this.store.loadState() !== 'ready') {
        return;
      }
      zoneOpened = true;
      untracked(() => this.openZone(zone));
    });
    effect(() => {
      if (this.store.turnLost()) {
        void this.router.navigate(['/queue', this.id()], {
          queryParams: { performance: this.store.performance()?.id },
        });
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

  /** Choosing the field takes places at once: there is no seat to pick there. */
  protected selectSector(sectorId: string): void {
    this.store.focusedSectorId.set(sectorId);
    this.requestedView.set('section');
    const sector = this.store.summaries().find((entry) => entry.id === sectorId);
    if (sector?.standing && sector.available >= this.store.quantity()) {
      this.store.selectStanding(sectorId);
    }
  }

  private openZone(zoneId: string): void {
    const [best] = this.store
      .summaries()
      .filter((sector) => sector.zoneId === zoneId && !sector.standing && sector.available > 0)
      .sort((a, b) => b.blocks - a.blocks || b.available - a.available);
    if (best) {
      this.selectSector(best.id);
    }
  }

  protected showView(view: NightView): void {
    this.requestedView.set(view);
  }

  /** One step out: from the seats or the view to the sector, and from there to the stadium. */
  protected goBack(): void {
    if (this.stadiumView() === 'section' || this.flat()) {
      this.store.focusedSectorId.set(null);
      this.requestedView.set('overview');
    } else {
      this.requestedView.set('section');
    }
  }

  protected turn(direction: -1 | 1): void {
    this.nightView()?.turn(direction);
  }

  protected zoom(factor: number): void {
    this.nightView()?.zoomBy(factor);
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
