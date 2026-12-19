import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import {
  CancellationImpact,
  ProducerEvent,
  ScheduledPerformance,
} from '../../core/backoffice/backoffice.models';
import { PRODUCER_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { formatWhen } from '../../core/data/format-when';
import { Button } from '../../shared/button/button';
import { Price } from '../../shared/price/price';

/** What is about to be cancelled: one performance, or the whole event. */
interface Cancellation {
  performance: ScheduledPerformance | null;
  impact: CancellationImpact;
}

/** Cancelling and moving the performances of a published event. */
@Component({
  selector: 'app-event-operations',
  imports: [Button, Price, RouterLink],
  template: `
    <div class="page">
      <a routerLink="/producer/events">Volver a mis shows</a>
      @if (event(); as event) {
        <div class="page-head">
          <h1 class="page-title">
            Funciones de <span class="senal">{{ event.name }}</span>
          </h1>
          @if (event.status !== 'cancelled' && upcoming().length) {
            <button appButton variant="quiet" type="button" (click)="ask(null)">
              Cancelar todo el show
            </button>
          }
        </div>
        <p class="notice" role="status" [hidden]="!message()">{{ message() }}</p>

        @if (cancelling(); as pending) {
          <section class="panel" aria-labelledby="confirm-title" role="alert">
            <h2 id="confirm-title" class="panel-title">
              ¿Cancelar
              {{
                pending.performance
                  ? 'la función del ' + when(pending.performance)
                  : 'todo el show'
              }}?
            </h2>
            <dl class="stats">
              <div class="panel">
                <dt>Órdenes a reembolsar</dt>
                <dd>{{ pending.impact.orders }}</dd>
              </div>
              <div class="panel">
                <dt>Entradas que se anulan</dt>
                <dd>{{ pending.impact.tickets }}</dd>
              </div>
              <div class="panel">
                <dt>Dinero a devolver</dt>
                <dd><app-price [amount]="pending.impact.amount" /></dd>
              </div>
            </dl>
            @if (pending.impact.pendingPayments) {
              <p class="muted-text">
                Hay {{ pending.impact.pendingPayments }} pagos en proceso: si se aprueban, también
                se reembolsan.
              </p>
            }
            <p class="muted-text">
              Les avisamos por email a los compradores. Esto no se puede deshacer.
            </p>
            <div class="actions-row">
              <button appButton type="button" [disabled]="working()" (click)="confirm()">
                Sí, cancelar y reembolsar
              </button>
              <button type="button" class="link-button" (click)="cancelling.set(null)">
                No, volver
              </button>
            </div>
          </section>
        }

        @for (performance of event.schedule; track performance.id) {
          <section class="panel" [attr.aria-label]="when(performance)">
            <div class="page-head">
              <h2 class="panel-title">{{ when(performance) }}</h2>
              @if (performance.cancelled) {
                <span class="badge is-alert">Cancelada</span>
              }
            </div>
            @if (isUpcoming(performance)) {
              <form
                class="fields"
                (submit)="reschedule($event, performance, date.value, time.value)"
              >
                <label class="field">
                  Nueva fecha
                  <input #date type="date" required />
                </label>
                <label class="field">
                  Nueva hora
                  <input #time type="time" required value="21:00" />
                </label>
                <div class="actions-row">
                  <button appButton type="submit" [disabled]="working()">Reprogramar</button>
                  <button type="button" class="link-button" (click)="ask(performance)">
                    Cancelar función
                  </button>
                </div>
              </form>
              <p class="muted-text">
                Al reprogramar las entradas siguen valiendo, y cada comprador puede pedir el
                reembolso durante unos días.
              </p>
            }
          </section>
        }
      } @else if (notFound()) {
        <p>No encontramos este show.</p>
      } @else {
        <p role="status">Cargando…</p>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventOperations implements OnInit {
  /** Route parameter. */
  readonly id = input.required<string>();

  private readonly repository = inject(PRODUCER_REPOSITORY);
  protected readonly auth = inject(AuthService);

  protected readonly event = signal<ProducerEvent | null>(null);
  protected readonly notFound = signal(false);
  protected readonly cancelling = signal<Cancellation | null>(null);
  protected readonly working = signal(false);
  protected readonly message = signal('');

  protected readonly upcoming = computed(
    () => this.event()?.schedule.filter((item) => this.isUpcoming(item)) ?? [],
  );

  ngOnInit(): void {
    this.load();
  }

  protected when(performance: ScheduledPerformance): string {
    return formatWhen(performance.startsAt);
  }

  protected isUpcoming(performance: ScheduledPerformance): boolean {
    return !performance.cancelled && Date.parse(performance.startsAt) > Date.now();
  }

  protected ask(performance: ScheduledPerformance | null): void {
    this.message.set('');
    this.repository.getImpact(this.id(), performance?.id).subscribe({
      next: (impact) => this.cancelling.set({ performance, impact }),
      error: () => this.message.set('No pudimos calcular el impacto. Probá de nuevo.'),
    });
  }

  protected confirm(): void {
    const pending = this.cancelling();
    if (!pending || this.working()) {
      return;
    }
    this.run(
      this.repository.cancel(this.id(), pending.performance?.id),
      'Cancelado. Los reembolsos ya están en camino.',
    );
  }

  protected reschedule(
    event: Event,
    performance: ScheduledPerformance,
    date: string,
    time: string,
  ): void {
    event.preventDefault();
    if (date && time && !this.working()) {
      this.run(
        this.repository.reschedule(this.id(), performance.id, { date, time }),
        'Reprogramada. Les avisamos a los compradores.',
      );
    }
  }

  private run(action: ReturnType<typeof this.repository.cancel>, done: string): void {
    this.working.set(true);
    action.subscribe({
      next: () => {
        this.working.set(false);
        this.cancelling.set(null);
        this.message.set(done);
        this.load();
      },
      error: () => {
        this.working.set(false);
        this.message.set('No pudimos hacer el cambio. Revisá la fecha y probá de nuevo.');
      },
    });
  }

  private load(): void {
    this.repository.getEvents().subscribe((events) => {
      const found = events.find((candidate) => candidate.id === this.id());
      this.event.set(found ?? null);
      this.notFound.set(!found);
    });
  }
}
