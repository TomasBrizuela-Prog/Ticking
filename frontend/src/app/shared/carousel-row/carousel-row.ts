import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Chevron } from '../icons/chevron';

/**
 * Horizontal scroll-snap row. Touch users swipe, keyboard users tab through the items
 * (the browser scrolls them into view) and pointer users get previous/next buttons.
 */
@Component({
  selector: 'app-carousel-row',
  imports: [Chevron],
  templateUrl: './carousel-row.html',
  styleUrl: './carousel-row.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CarouselRow {
  readonly label = input.required<string>();

  private readonly track = viewChild.required<ElementRef<HTMLElement>>('track');

  protected readonly canScrollBack = signal(false);
  protected readonly canScrollForward = signal(false);

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const element = this.track().nativeElement;
      const update = () => this.updateEdges();
      // Items usually arrive after the first render, and the viewport can change size.
      const mutations = new MutationObserver(update);
      mutations.observe(element, { childList: true, subtree: true });
      const resizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
      resizes?.observe(element);
      update();

      destroyRef.onDestroy(() => {
        mutations.disconnect();
        resizes?.disconnect();
      });
    });
  }

  protected updateEdges(): void {
    const { scrollLeft, scrollWidth, clientWidth } = this.track().nativeElement;
    this.canScrollBack.set(scrollLeft > 1);
    this.canScrollForward.set(scrollLeft + clientWidth < scrollWidth - 1);
  }

  /** Scrolls one page in the given direction. */
  protected scrollPage(direction: -1 | 1): void {
    const element = this.track().nativeElement;
    element.scrollBy({ left: direction * element.clientWidth, behavior: 'smooth' });
  }
}
