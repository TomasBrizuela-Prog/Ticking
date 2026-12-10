import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * The iridescent foil strip.
 *
 * ONLY for things the user owns: their selected seats, their hold and their ticket.
 * Never use it as decoration, on buttons or on backgrounds.
 */
@Component({
  selector: 'app-holo-stripe',
  template: '',
  styles: `
    :host {
      display: block;
      flex: none;
      height: 14px;
      background: linear-gradient(
        90deg,
        var(--color-holo-cian),
        var(--color-holo-lila),
        var(--color-holo-durazno)
      );
    }

    :host(.vertical) {
      width: 8px;
      height: auto;
      align-self: stretch;
      background: linear-gradient(
        180deg,
        var(--color-holo-cian),
        var(--color-holo-lila),
        var(--color-holo-durazno)
      );
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[class.vertical]': 'vertical()',
  },
})
export class HoloStripe {
  readonly vertical = input(false);
}
