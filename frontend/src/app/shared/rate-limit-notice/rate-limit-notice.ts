import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { RateLimitState } from '../../core/rate-limit/rate-limit';
import { createCountdown } from '../countdown/countdown';

/** Tells whoever hit a rate limit how long to wait. It leaves on its own when the wait ends. */
@Component({
  selector: 'app-rate-limit-notice',
  template: `
    @if (wait(); as seconds) {
      <div class="notice" role="alert">
        <p>Hiciste demasiados intentos seguidos. Probá de nuevo en {{ seconds }}.</p>
        <button type="button" (click)="state.dismiss()">Cerrar</button>
      </div>
    }
  `,
  styles: `
    .notice {
      position: fixed;
      inset-inline: var(--space-2);
      bottom: var(--space-2);
      z-index: 100;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      max-width: 560px;
      margin-inline: auto;
      padding: var(--space-2) var(--space-3);
      border-radius: var(--radius-md);
      background: var(--color-tinta);
      color: var(--color-yeso);
      box-shadow: var(--shadow-maqueta);
    }

    button {
      padding: var(--space-1);
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      font-weight: 700;
      text-decoration: underline;
      cursor: pointer;
    }

    button:focus-visible {
      outline: 2px solid var(--color-yeso);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RateLimitNotice {
  protected readonly state = inject(RateLimitState);
  private readonly countdown = createCountdown(this.state.retryAt);

  /** The time left, as people say it. */
  protected readonly wait = computed(() => {
    const left = this.countdown.secondsLeft();
    if (!left) {
      return null;
    }
    if (left < 60) {
      return left === 1 ? '1 segundo' : `${left} segundos`;
    }
    const minutes = Math.ceil(left / 60);
    return minutes === 1 ? '1 minuto' : `${minutes} minutos`;
  });

  constructor() {
    effect(() => {
      if (this.countdown.expired()) {
        this.state.dismiss();
      }
    });
  }
}
