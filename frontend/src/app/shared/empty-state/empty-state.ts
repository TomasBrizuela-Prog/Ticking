import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** What a list shows when there is nothing in it: what happened and what to do next. */
@Component({
  selector: 'app-empty-state',
  template: `
    <p class="title">{{ heading() }}</p>
    @if (text()) {
      <p class="text">{{ text() }}</p>
    }
    <ng-content />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-1);
      padding: var(--space-4) var(--space-2);
      border: 1px dashed var(--color-niebla);
      border-radius: var(--radius-md);
      text-align: center;
    }

    .title {
      font-weight: 700;
    }

    .text {
      max-width: 44ch;
      font-size: var(--size-ui);
      color: var(--color-grafito);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmptyState {
  readonly heading = input.required<string>();
  readonly text = input('');
}
