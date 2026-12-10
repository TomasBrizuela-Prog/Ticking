import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Section title in signage type, with an optional hint below and actions on the right. */
@Component({
  selector: 'app-section-header',
  template: `
    <div>
      <h2 class="senal" [id]="headingId()">{{ heading() }}</h2>
      <ng-content select="[sectionHint]" />
    </div>
    <ng-content />
  `,
  styles: `
    :host {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: var(--space-2) var(--space-3);
      padding: 0 var(--page-gutter);
      margin-bottom: var(--space-1);
    }

    h2 {
      font-size: var(--size-senal-l);
      line-height: var(--line-senal-l);
      font-weight: 900;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SectionHeader {
  readonly heading = input.required<string>();
  readonly headingId = input<string>('');
}
