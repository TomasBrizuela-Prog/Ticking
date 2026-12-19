import { ChangeDetectionStrategy, Component, effect, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Button } from '../../shared/button/button';
import { Chevron } from '../../shared/icons/chevron';
import { prefersReducedMotion } from '../../shared/motion/prefers-reduced-motion';
import { Poster } from '../../shared/poster/poster';
import { Price } from '../../shared/price/price';
import { AUTOPLAY_INTERVAL_MS, HeroCarouselState } from './hero-carousel.state';

@Component({
  selector: 'app-hero-carousel',
  imports: [Button, Chevron, Poster, Price, RouterLink],
  templateUrl: './hero-carousel.html',
  styleUrl: './hero-carousel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(pointerenter)': 'state().setPaused("hover", true)',
    '(pointerleave)': 'state().setPaused("hover", false)',
    '(focusin)': 'state().setPaused("focus", true)',
    '(focusout)': 'onFocusOut($event)',
    '(document:visibilitychange)': 'onVisibilityChange()',
  },
})
export class HeroCarousel {
  readonly state = input.required<HeroCarouselState>();
  /** By event id. */
  readonly queueNotes = input<ReadonlyMap<string, string>>(new Map());

  protected readonly interval = `${AUTOPLAY_INTERVAL_MS}ms`;

  constructor() {
    effect(() => {
      this.state().setPaused('reducedMotion', prefersReducedMotion());
      this.onVisibilityChange();
    });

    effect((onCleanup) => {
      const state = this.state();
      // Reading the slide restarts the timer after every change, manual or automatic.
      state.currentSlide();
      if (!state.autoplaying()) {
        return;
      }
      const timer = setTimeout(() => state.next(), AUTOPLAY_INTERVAL_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }

  protected onFocusOut(event: FocusEvent): void {
    const host = event.currentTarget as HTMLElement;
    if (!host.contains(event.relatedTarget as Node | null)) {
      this.state().setPaused('focus', false);
    }
  }

  protected onVisibilityChange(): void {
    this.state().setPaused('hidden', document.visibilityState === 'hidden');
  }
}
