import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { QueueAccess } from '../../core/queue/queue-access';
import { createCountdown } from '../countdown/countdown';

/** How long is left of the turn to buy. Empty for performances without a queue. */
@Component({
  selector: 'app-admission-banner',
  imports: [RouterLink],
  template: `
    @if (turn(); as current) {
      @if (countdown.expired()) {
        <p class="banner is-over" role="alert">
          Tu turno de compra venció.
          <a
            [routerLink]="['/queue', current.eventId]"
            [queryParams]="{ performance: current.performanceId }"
            >Volvé a la fila</a
          >
          para seguir comprando.
        </p>
      } @else {
        <p class="banner" [class.is-over]="countdown.lastMinute()">
          Tu turno de compra vence en
          <strong class="tabular" role="timer">{{ countdown.label() }}</strong>
        </p>
      }
    }
  `,
  styles: `
    .banner {
      padding: var(--space-1) var(--page-gutter);
      background: var(--color-yeso);
      color: var(--color-tinta);
      text-align: center;
    }

    .is-over {
      color: var(--color-alerta);
    }

    a {
      color: inherit;
      font-weight: 700;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdmissionBanner {
  readonly performanceId = input<string>();

  private readonly access = inject(QueueAccess);
  protected readonly turn = computed(() => this.access.turn(this.performanceId() ?? ''));
  protected readonly countdown = createCountdown(computed(() => this.turn()?.expiresAt ?? null));
}
