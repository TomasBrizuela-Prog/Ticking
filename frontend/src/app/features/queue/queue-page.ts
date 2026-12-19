import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  InjectionToken,
  input,
  linkedSignal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { tap } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { VerifyEmailNotice } from '../../core/auth/verify-email-notice';
import { formatWhen } from '../../core/data/format-when';
import { EVENTS_REPOSITORY } from '../../core/data/repositories';
import { QueueAccess } from '../../core/queue/queue-access';
import { onDay } from '../../core/queue/queue-note';
import { QUEUE_REPOSITORY, QueueState } from '../../core/queue/queue.repository';
import { Button } from '../../shared/button/button';
import { createCountdown } from '../../shared/countdown/countdown';
import { formatMinutes, formatRemaining } from './wait-time';

/** How long "it is your turn" stays on screen before moving on to the seats. */
export const ENTER_DELAY_MS = new InjectionToken<number>('ENTER_DELAY_MS', {
  factory: () => 3000,
});

/** Virtual waiting room of a performance on high demand. */
@Component({
  selector: 'app-queue-page',
  imports: [Button, RouterLink, VerifyEmailNotice],
  templateUrl: './queue-page.html',
  styleUrl: './queue-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QueuePage {
  readonly id = input.required<string>();
  /** Query parameter: which performance to wait for. */
  readonly performance = input<string>();

  private readonly queue = inject(QUEUE_REPOSITORY);
  private readonly access = inject(QueueAccess);
  private readonly events = inject(EVENTS_REPOSITORY);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly enterDelay = inject(ENTER_DELAY_MS);

  protected readonly event = rxResource({
    params: () => this.id(),
    stream: ({ params }) => this.events.getById(params),
  });

  protected readonly when = computed(() => {
    const event = this.event.hasValue() ? this.event.value() : null;
    const performance = event?.performances.find((item) => item.id === this.performance());
    return event && performance ? `${formatWhen(performance.startsAt)}. ${event.venue}` : '';
  });

  protected readonly state = rxResource({
    params: () => {
      const performanceId = this.performance();
      return performanceId ? { eventId: this.id(), performanceId } : undefined;
    },
    stream: ({ params }) =>
      this.queue
        .join(params.eventId, params.performanceId)
        .pipe(tap((state) => this.keep(params.eventId, params.performanceId, state))),
  });

  protected readonly current = computed(() => (this.state.hasValue() ? this.state.value() : null));

  protected readonly unverified = computed(() => this.auth.user()?.emailVerified === false);

  private readonly opening = createCountdown(
    computed(() => timeOf(this.current(), 'WAITING_ROOM', 'opensAt')),
  );
  protected readonly untilOpening = computed(() =>
    formatRemaining(this.opening.secondsLeft() ?? 0),
  );
  protected readonly opensLabel = computed(() => {
    const opensAt = this.current()?.opensAt;
    return opensAt ? onDay(opensAt) : '';
  });

  protected readonly turn = createCountdown(
    computed(() => timeOf(this.current(), 'ADMITTED', 'expiresAt')),
  );

  /** How many were ahead when the user first saw the line. */
  private readonly initialAhead = linkedSignal<QueueState | null, number | null>({
    source: this.current,
    computation: (state, previous) =>
      previous?.value ?? (state?.status === 'WAITING' ? state.peopleAhead : null),
  });

  /** From 0 (just arrived) to 100 (next). */
  protected readonly progress = computed(() => {
    const initial = this.initialAhead();
    const ahead = this.current()?.peopleAhead ?? 0;
    return initial ? Math.round(Math.max(0, 1 - ahead / initial) * 100) : 100;
  });

  protected readonly estimate = computed(() =>
    formatMinutes(this.current()?.estimatedSeconds ?? 0),
  );

  protected readonly grace = computed(() => formatMinutes(this.current()?.graceSeconds ?? 0));

  constructor() {
    effect((onCleanup) => {
      const status = this.current()?.status;
      // Nothing to wait for: an old link, or the queue was switched off.
      if (status === 'OPEN') {
        untracked(() => this.enter());
      } else if (status === 'ADMITTED') {
        const timer = setTimeout(() => this.enter(), this.enterDelay);
        onCleanup(() => clearTimeout(timer));
      }
    });
  }

  protected join(): void {
    this.state.reload();
  }

  protected leave(): void {
    const performanceId = this.performance() ?? '';
    const away = () => void this.router.navigate(['/events', this.id()]);
    this.queue.leave(this.id(), performanceId).subscribe({ next: away, error: away });
  }

  private enter(): void {
    void this.router.navigate(['/events', this.id(), 'seats'], {
      queryParams: { performance: this.performance() },
      replaceUrl: true,
    });
  }

  private keep(eventId: string, performanceId: string, state: QueueState): void {
    const { status, token, expiresAt } = state;
    if (status === 'ADMITTED' && token && expiresAt) {
      this.access.admit({ eventId, performanceId, token, expiresAt: Date.parse(expiresAt) });
    } else if (status === 'NOT_JOINED') {
      this.access.forget(performanceId);
    }
  }
}

/** An instant of the state, while it has that status. */
function timeOf(
  state: QueueState | null,
  status: QueueState['status'],
  field: 'opensAt' | 'expiresAt',
): number | null {
  const instant = state?.status === status ? state[field] : null;
  return instant ? Date.parse(instant) : null;
}
