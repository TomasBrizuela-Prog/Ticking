import { ChangeDetectionStrategy, Component, model } from '@angular/core';

/** Eye button that shows or hides what is typed in a password input. */
@Component({
  selector: 'app-password-toggle',
  template: `
    <button
      type="button"
      [attr.aria-label]="visible() ? 'Ocultar contraseña' : 'Mostrar contraseña'"
      [attr.aria-pressed]="visible()"
      (click)="visible.set(!visible())"
    >
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
        @if (visible()) {
          <path d="M4 20 20 4" />
        }
      </svg>
    </button>
  `,
  styles: `
    button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 44px;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--color-grafito);
      cursor: pointer;
    }

    svg {
      fill: none;
      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: round;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasswordToggle {
  readonly visible = model(false);
}
