import { inject, Injectable, InjectionToken } from '@angular/core';
import { concat, defer, interval, map, Observable, of, startWith, takeWhile } from 'rxjs';
import { QueueRepository, QueueState } from './queue.repository';

/** Time between queue updates in the simulation. */
export const QUEUE_TICK_MS = new InjectionToken<number>('QueueTickMs', {
  providedIn: 'root',
  factory: () => 2000,
});

const START_POSITION = 1240;
/** People let in on every tick. */
const BATCH = 155;
const ADMITTED_PER_MINUTE = 400;
const SOLD_OUT_EVENTS = new Set(['argentina-brasil']);

/** Simulated queue: the position drops steadily until the user is let in. */
@Injectable()
export class MockQueueRepository implements QueueRepository {
  private readonly tickMs = inject(QUEUE_TICK_MS);
  /** Kept per event, so leaving the page does not lose the place. */
  private readonly positions = new Map<string, number>();

  join(eventId: string): Observable<QueueState> {
    if (SOLD_OUT_EVENTS.has(eventId)) {
      return of({ status: 'soldOut' });
    }
    return defer(() => {
      const start = this.positions.get(eventId) ?? START_POSITION;
      const waiting = interval(this.tickMs).pipe(
        map((tick) => start - (tick + 1) * BATCH),
        startWith(start),
        takeWhile((position) => position > 0),
        map((position): QueueState => {
          this.positions.set(eventId, position);
          return {
            status: 'waiting',
            position,
            estimatedMinutes: Math.max(1, Math.ceil(position / ADMITTED_PER_MINUTE)),
            progress: 1 - position / START_POSITION,
          };
        }),
      );
      return concat(waiting, of<QueueState>({ status: 'admitted' }));
    });
  }
}
