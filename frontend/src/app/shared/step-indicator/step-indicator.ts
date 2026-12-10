import { ChangeDetectionStrategy, Component, input } from '@angular/core';

const STEPS = ['Cantidad', 'Lugar', 'Pago'];

/** Purchase progress, shown on dark headers. */
@Component({
  selector: 'app-step-indicator',
  template: `
    <ol aria-label="Pasos de la compra">
      @for (step of steps; track step; let index = $index) {
        <li
          [class.current]="index + 1 === current()"
          [attr.aria-current]="index + 1 === current() ? 'step' : null"
        >
          {{ index + 1 }}. {{ step }}
        </li>
      }
    </ol>
  `,
  styles: `
    ol {
      display: flex;
      gap: var(--space-3);
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: var(--size-ui);
      font-weight: 500;
      color: var(--color-on-dark-muted);
    }

    .current {
      color: var(--color-on-dark);
      font-weight: 700;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StepIndicator {
  readonly current = input.required<1 | 2 | 3>();
  protected readonly steps = STEPS;
}
