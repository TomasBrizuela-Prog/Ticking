import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { prefersReducedMotion } from './prefers-reduced-motion';

/**
 * Fades a block in the first time it scrolls into view. Without IntersectionObserver, or when
 * the user prefers reduced motion, the block is simply visible.
 */
@Directive({ selector: '[appReveal]' })
export class Reveal {
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    if (typeof IntersectionObserver === 'undefined' || prefersReducedMotion()) {
      return;
    }
    element.classList.add('reveal');
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          element.classList.add('is-visible');
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -40px 0px' },
    );
    observer.observe(element);
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }
}
