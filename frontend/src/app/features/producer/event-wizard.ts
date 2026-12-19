import { computed, signal } from '@angular/core';
import { EventDraft, VenueOption } from '../../core/backoffice/backoffice.models';
import { Cents } from '../../core/data/models';

export const WIZARD_STEPS = ['Información', 'Afiche', 'Funciones', 'Sala', 'Precios'] as const;

const SERVICE_FEE_RATE = 0.1;
export const MAX_FLYER_BYTES = 2 * 1024 * 1024;
export const DEFAULT_PURCHASE_LIMIT = 8;
export const MAX_PURCHASE_LIMIT = 20;

const VENUE_CLOCK = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Argentina/Buenos_Aires',
});

/** The "YYYY-MM-DD HH:mm" the organizer typed for an instant. */
export function venueClock(instant: string): string {
  return VENUE_CLOCK.format(new Date(instant));
}

/** What the buyer pays for a ticket whose producer share is `basePrice`. */
export function finalPrice(basePrice: Cents): Cents {
  return Math.round((basePrice * (1 + SERVICE_FEE_RATE)) / 100) * 100;
}

export function emptyDraft(id: string): EventDraft {
  return {
    id,
    name: '',
    category: 'recitales',
    description: '',
    flyerUrl: null,
    doorsOpen: null,
    address: null,
    minimumAge: null,
    performances: [{ date: '', time: '21:00' }],
    venueId: '',
    prices: [],
    status: 'draft',
    purchaseLimit: DEFAULT_PURCHASE_LIMIT,
  };
}

/** State of the create/edit event wizard: one draft, edited step by step. */
export class EventWizard {
  private readonly current = signal<EventDraft>(emptyDraft(''));
  private readonly stepIndex = signal(0);

  readonly draft = this.current.asReadonly();
  readonly step = this.stepIndex.asReadonly();
  readonly isLastStep = computed(() => this.stepIndex() === WIZARD_STEPS.length - 1);

  /** What is missing in the current step; empty when it is complete. */
  readonly problem = computed(() => this.problemIn(this.stepIndex()));

  readonly canPublish = computed(() => WIZARD_STEPS.every((_, step) => !this.problemIn(step)));

  load(draft: EventDraft): void {
    this.current.set(draft);
    this.stepIndex.set(0);
  }

  update(changes: Partial<EventDraft>): void {
    this.current.update((draft) => ({ ...draft, ...changes }));
  }

  next(): void {
    if (!this.problem() && !this.isLastStep()) {
      this.stepIndex.update((step) => step + 1);
    }
  }

  back(): void {
    this.stepIndex.update((step) => Math.max(0, step - 1));
  }

  addPerformance(): void {
    this.update({
      performances: [...this.draft().performances, { date: '', time: '21:00' }],
    });
  }

  setPerformance(index: number, changes: { date?: string; time?: string }): void {
    this.update({
      performances: this.draft().performances.map((performance, position) =>
        position === index ? { ...performance, ...changes } : performance,
      ),
    });
  }

  removePerformance(index: number): void {
    this.update({
      performances: this.draft().performances.filter((_, position) => position !== index),
    });
  }

  /** Choosing a venue lists its zones, keeping the prices already typed for them. */
  selectVenue(venue: VenueOption): void {
    const previous = new Map(this.draft().prices.map((price) => [price.zoneId, price.basePrice]));
    this.update({
      venueId: venue.id,
      prices: venue.zones.map((zone) => ({
        zoneId: zone.id,
        zoneName: zone.name,
        basePrice: previous.get(zone.id) ?? 0,
      })),
    });
  }

  /** The price is typed in pesos and stored in cents. */
  setBasePrice(zoneId: string, pesos: number): void {
    const basePrice = Number.isFinite(pesos) && pesos > 0 ? Math.round(pesos * 100) : 0;
    this.update({
      prices: this.draft().prices.map((price) =>
        price.zoneId === zoneId ? { ...price, basePrice } : price,
      ),
    });
  }

  private problemIn(step: number): string {
    const draft = this.draft();
    switch (step) {
      case 0:
        return draft.name.trim() ? '' : 'Escribí el nombre del show.';
      case 2: {
        if (draft.performances.length === 0) {
          return 'Agregá al menos una función.';
        }
        const complete = draft.performances.every((item) => item.date && item.time);
        return complete ? '' : 'Completá fecha y hora de cada función.';
      }
      case 3:
        return draft.venueId ? '' : 'Elegí una sala.';
      case 4: {
        const priced =
          draft.prices.length > 0 && draft.prices.every((price) => price.basePrice > 0);
        return priced ? '' : 'Poné un precio a cada sector.';
      }
      default:
        // The flyer is optional: without one a poster is generated.
        return '';
    }
  }
}
