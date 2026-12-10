import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-footer',
  template: `
    <footer class="on-dark">
      <span class="wordmark senal">Ticking</span>
      <span>Todos los precios son finales e incluyen el cargo por servicio.</span>
    </footer>
  `,
  styles: `
    footer {
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: var(--space-3);
      padding: 32px var(--page-gutter);
      background: var(--color-tinta);
      color: var(--color-on-dark-muted);
      font-size: var(--size-ui);
    }

    .wordmark {
      color: var(--color-on-dark);
      font-size: 24px;
      font-weight: 900;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppFooter {}
