import { computed, signal } from '@angular/core';
import { EventSummary } from '../../core/data/models';

export const AUTOPLAY_INTERVAL_MS = 7000;

export type PauseReason = 'hover' | 'focus' | 'hidden' | 'reducedMotion';

export type PilePosition = 'front' | 'second' | 'third' | 'back';

/**
 * State of the featured carousel. It shows either the featured event at the current slide or
 * an event pinned from outside the carousel (the ranking).
 */
export class HeroCarouselState {
  private readonly featured = signal<EventSummary[]>([]);
  private readonly slide = signal(0);
  private readonly pinned = signal<EventSummary | null>(null);
  private readonly pauses = signal<ReadonlySet<PauseReason>>(new Set());

  readonly slides = this.featured.asReadonly();
  readonly currentSlide = this.slide.asReadonly();

  readonly active = computed(() => this.pinned() ?? this.featured()[this.slide()] ?? null);

  /** Null while a pinned event is shown: no thumbnail is active then. */
  readonly activeThumbnail = computed(() => (this.pinned() ? null : this.slide()));

  readonly autoplaying = computed(
    () => !this.pinned() && this.pauses().size === 0 && this.featured().length > 1,
  );

  /** Every event that may appear in the poster pile, in a stable order for transitions. */
  readonly posters = computed(() => {
    const featured = this.featured();
    const pinned = this.pinned();
    const isExtra = pinned && !featured.some((event) => event.id === pinned.id);
    return isExtra ? [...featured, pinned] : featured;
  });

  /** Where each poster sits: the active one in front, the next two featured behind it. */
  readonly pile = computed(() => {
    const active = this.active();
    const positions = new Map<string, PilePosition>();
    if (!active) {
      return positions;
    }
    const queue = this.featured().filter((event) => event.id !== active.id);
    positions.set(active.id, 'front');
    queue.slice(0, 2).forEach((event, index) => {
      positions.set(event.id, index === 0 ? 'second' : 'third');
    });
    return positions;
  });

  setSlides(events: EventSummary[]): void {
    this.featured.set(events);
  }

  next(): void {
    this.goTo(this.slide() + 1);
  }

  previous(): void {
    this.goTo(this.slide() - 1);
  }

  /** Returns to the carousel at the given slide, wrapping around both ends. */
  goTo(index: number): void {
    const count = this.featured().length;
    if (count === 0) {
      return;
    }
    this.pinned.set(null);
    this.slide.set(((index % count) + count) % count);
  }

  pin(event: EventSummary): void {
    this.pinned.set(event);
  }

  setPaused(reason: PauseReason, paused: boolean): void {
    if (this.pauses().has(reason) === paused) {
      return;
    }
    const next = new Set(this.pauses());
    if (paused) {
      next.add(reason);
    } else {
      next.delete(reason);
    }
    this.pauses.set(next);
  }
}
