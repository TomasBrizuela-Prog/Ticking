import { inject, Injectable, signal, untracked } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of, switchMap } from 'rxjs';
import { EVENTS_REPOSITORY } from '../data/repositories';
import { QUEUE_REPOSITORY, QueuedPerformance } from './queue.repository';

const STORAGE_KEY = 'ticking.queue.turns';

/** The turn to buy a performance. */
export interface QueueTurn {
  eventId: string;
  performanceId: string;
  token: string;
  /** Epoch milliseconds. */
  expiresAt: number;
}

/** The turns this tab got. They survive a reload; the backend decides whether they are good. */
@Injectable({ providedIn: 'root' })
export class QueueAccess {
  private readonly turns = signal<QueueTurn[]>(readTurns());

  admit(turn: QueueTurn): void {
    this.store([...this.without(turn.performanceId), turn]);
  }

  forget(performanceId: string): void {
    this.store(this.without(performanceId));
  }

  forgetAll(): void {
    this.store([]);
  }

  /** The turn, expired or not. Reactive. */
  turn(performanceId: string): QueueTurn | null {
    return this.turns().find((turn) => turn.performanceId === performanceId) ?? null;
  }

  isAdmitted(performanceId: string): boolean {
    return (this.turn(performanceId)?.expiresAt ?? 0) > Date.now();
  }

  /** What the purchase requests carry. */
  tokens(): string[] {
    const now = Date.now();
    return this.turns()
      .filter((turn) => turn.expiresAt > now)
      .map((turn) => turn.token);
  }

  /** Untracked: an effect that writes the turns must not depend on them, or it never ends. */
  private without(performanceId: string): QueueTurn[] {
    return untracked(this.turns).filter((turn) => turn.performanceId !== performanceId);
  }

  private store(turns: QueueTurn[]): void {
    this.turns.set(turns);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(turns));
    } catch {
      // Without storage the turn lasts until the page is reloaded.
    }
  }
}

function readTurns(): QueueTurn[] {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '[]') as QueueTurn[];
  } catch {
    return [];
  }
}

/**
 * Sends buyers of a queued performance to the waiting room before the seat map. It is only a
 * convenience: the backend refuses whoever has no turn.
 */
export const queueGuard: CanActivateFn = (route) => {
  const eventId = route.paramMap.get('id') ?? '';
  const asked = route.queryParamMap.get('performance');
  const router = inject(Router);
  const access = inject(QueueAccess);
  const events = inject(EVENTS_REPOSITORY);

  const toQueue = (performanceId: string) =>
    access.isAdmitted(performanceId)
      ? true
      : router.createUrlTree(['/queue', eventId], {
          queryParams: { performance: performanceId },
        });

  /** Without a performance in the address, only an event with a single one can be queued. */
  const choose = (queued: QueuedPerformance[]) =>
    events.getById(eventId).pipe(
      map((event) => {
        const open = event.performances.filter((performance) => !performance.cancelled);
        return open.length === 1
          ? toQueue(queued[0].performanceId)
          : router.createUrlTree(['/events', eventId]);
      }),
    );

  return inject(QUEUE_REPOSITORY)
    .queued()
    .pipe(
      switchMap((all) => {
        const queued = all.filter((item) => item.eventId === eventId);
        if (asked) {
          return of(queued.some((item) => item.performanceId === asked) ? toQueue(asked) : true);
        }
        return queued.length ? choose(queued) : of(true);
      }),
      // The page itself handles what fails here.
      catchError(() => of(true)),
    );
};
