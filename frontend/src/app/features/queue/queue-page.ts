import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { tap } from 'rxjs';
import { EVENTS_REPOSITORY } from '../../core/data/repositories';
import { QueueAccess } from '../../core/queue/queue-access';
import { QUEUE_REPOSITORY } from '../../core/queue/queue.repository';
import { Button } from '../../shared/button/button';

/** Virtual waiting room of a high-demand event. */
@Component({
  selector: 'app-queue-page',
  imports: [Button, RouterLink],
  template: `
    <div class="room on-dark">
      <a class="wordmark senal" routerLink="/">Ticking</a>
      <main class="card">
        @if (event.hasValue()) {
          <h1 class="senal">{{ event.value().name }}</h1>
          <p class="when">{{ event.value().dateLabel }}. {{ event.value().venue }}</p>
        }

        @if (state.value(); as queue) {
          @switch (queue.status) {
            @case ('waiting') {
              <p class="label">Tu lugar en la fila</p>
              <p class="position tabular">{{ queue.position }}</p>
              <div
                class="progress"
                role="progressbar"
                aria-label="Avance en la fila"
                aria-valuemin="0"
                aria-valuemax="100"
                [attr.aria-valuenow]="percent(queue.progress)"
              >
                <span [style.width.%]="percent(queue.progress)"></span>
              </div>
              <p role="status">
                Tiempo estimado: {{ queue.estimatedMinutes }}
                {{ queue.estimatedMinutes === 1 ? 'minuto' : 'minutos' }}
              </p>
              <p class="keep">
                Dejá esta pestaña abierta para conservar tu lugar. Entrás automáticamente cuando sea
                tu turno.
              </p>
            }
            @case ('admitted') {
              <p class="position" role="status">Es tu turno</p>
              <p>Tenés tu lugar para elegir asientos ahora.</p>
              <a
                appButton
                variant="inverse"
                [large]="true"
                [routerLink]="['/events', id(), 'seats']"
                [queryParams]="{ performance: performance() }"
              >
                Elegir mi lugar
              </a>
            }
            @case ('soldOut') {
              <p class="position" role="status">Entradas agotadas</p>
              <p>Se vendieron todas las entradas de esta función. No hace falta que esperes.</p>
              <a appButton variant="inverse" [large]="true" routerLink="/search">Ver otros shows</a>
            }
          }
        }
      </main>
    </div>
  `,
  styleUrl: './queue-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QueuePage {
  readonly id = input.required<string>();
  /** Query parameter, handed back to the seat map. */
  readonly performance = input<string>();

  private readonly queue = inject(QUEUE_REPOSITORY);
  private readonly access = inject(QueueAccess);
  private readonly events = inject(EVENTS_REPOSITORY);

  protected readonly event = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.events.getById(params),
  });

  protected readonly state = rxResource({
    params: () => this.id(),
    stream: ({ params }) =>
      this.queue.join(params).pipe(
        tap((state) => {
          if (state.status === 'admitted') {
            this.access.admit(params);
          }
        }),
      ),
  });

  protected percent(progress: number): number {
    return Math.round(progress * 100);
  }
}
