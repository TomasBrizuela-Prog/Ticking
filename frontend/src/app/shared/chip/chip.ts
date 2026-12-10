import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** Toggle chip. The pressed state is exposed to assistive technology through aria-pressed. */
@Component({
  selector: 'app-chip',
  template: `
    <button type="button" [attr.aria-pressed]="pressed()" (click)="toggled.emit()">
      <ng-content />
    </button>
  `,
  styles: `
    button {
      min-height: 44px;
      padding: 0 var(--space-2);
      border: 1px solid var(--color-niebla);
      border-radius: var(--radius-pill);
      background: transparent;
      color: var(--color-tinta);
      font-size: var(--size-ui);
      font-weight: 500;
      cursor: pointer;
    }

    button[aria-pressed='true'] {
      border-color: var(--color-tinta);
      background: var(--color-tinta);
      color: var(--color-yeso);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Chip {
  readonly pressed = input(false);
  readonly toggled = output<void>();
}
