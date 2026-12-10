import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type ButtonVariant = 'primary' | 'quiet' | 'inverse' | 'outline-inverse';

/**
 * Pill button. It decorates a native element, so use <button appButton> for actions and
 * <a appButton routerLink="..."> for navigation.
 */
@Component({
  // An attribute selector keeps the native element, with its semantics and keyboard support.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'button[appButton], a[appButton]',
  template: '<ng-content />',
  styleUrl: './button.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': '"btn btn--" + variant()',
    '[class.btn--large]': 'large()',
  },
})
export class Button {
  readonly variant = input<ButtonVariant>('primary');
  readonly large = input(false);
}
