import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Cents } from '../../core/data/models';
import { formatPrice } from './format-price';

/** A price as the buyer pays it. Always pass the final amount, fees included. */
@Component({
  selector: 'app-price',
  template: `
    @if (fromLabel()) {
      <span class="from">{{ fromLabel() }}</span>
    }
    <span class="amount tabular">{{ formatted() }}</span>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex-direction: column;
      white-space: nowrap;
    }

    .from {
      font-size: var(--size-small);
      line-height: var(--line-small);
      font-weight: 400;
      opacity: 0.85;
    }

    .amount {
      font-weight: 700;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Price {
  readonly amount = input.required<Cents>();
  /** Optional label above the amount, e.g. "Desde, precio final". */
  readonly fromLabel = input<string>('');

  protected readonly formatted = computed(() => formatPrice(this.amount()));
}
