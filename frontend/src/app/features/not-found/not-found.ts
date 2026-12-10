import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Button } from '../../shared/button/button';

@Component({
  selector: 'app-not-found',
  imports: [Button, RouterLink],
  template: `
    <section aria-labelledby="not-found-title">
      <p class="code">Error 404</p>
      <h1 id="not-found-title" class="senal">Esta puerta no existe</h1>
      <p class="hint">La página que buscás no está. Volvé al inicio para ver los shows.</p>
      <a appButton routerLink="/">Ver shows</a>
    </section>
  `,
  styles: `
    section {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-2);
      max-width: var(--page-max-width);
      margin: 0 auto;
      padding: 96px var(--page-gutter);
    }

    h1 {
      font-size: clamp(56px, 10vw, var(--size-senal-xl));
      line-height: 0.92;
      font-weight: 900;
    }

    .code,
    .hint {
      color: var(--color-grafito);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFound {}
