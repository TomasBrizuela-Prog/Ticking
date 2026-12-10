import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Decorative arrow. The surrounding control must provide the accessible label. */
@Component({
  selector: 'app-chevron',
  template: `
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        [attr.d]="direction() === 'left' ? 'M10 3L5 8l5 5' : 'M6 3l5 5-5 5'"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
      />
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Chevron {
  readonly direction = input.required<'left' | 'right'>();
}
