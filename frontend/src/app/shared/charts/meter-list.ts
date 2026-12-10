import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export interface MeterItem {
  label: string;
  /** From 0 to 1. */
  ratio: number;
  detail: string;
}

/** Horizontal bars with a label each: occupancy per sector, steps of a funnel. */
@Component({
  selector: 'app-meter-list',
  template: `
    <ul>
      @for (item of items(); track item.label) {
        <li>
          <span class="row">
            <span>{{ item.label }}</span>
            <span class="detail">{{ item.detail }}</span>
          </span>
          <span class="bar" aria-hidden="true">
            <span [style.width.%]="item.ratio * 100"></span>
          </span>
        </li>
      }
    </ul>
  `,
  styles: `
    ul {
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: var(--size-ui);
    }

    .row {
      display: flex;
      justify-content: space-between;
      gap: var(--space-2);
    }

    .detail {
      color: var(--color-grafito);
      font-variant-numeric: tabular-nums;
    }

    .bar {
      display: block;
      height: 8px;
      margin-top: 4px;
      overflow: hidden;
      border-radius: var(--radius-pill);
      background: var(--color-niebla-suave);

      span {
        display: block;
        height: 100%;
        background: var(--color-tinta);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeterList {
  readonly items = input.required<MeterItem[]>();
}
