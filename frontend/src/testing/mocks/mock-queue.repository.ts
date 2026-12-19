import { Injectable } from '@angular/core';
import { Observable, of, Subject } from 'rxjs';
import {
  QueuedPerformance,
  QueueRepository,
  QueueState,
} from '../../app/core/queue/queue.repository';

/** A queue driven by the test: what is queued, and what each state is. */
@Injectable()
export class MockQueueRepository implements QueueRepository {
  performances: QueuedPerformance[] = [];
  readonly states = new Subject<QueueState>();

  queued(): Observable<QueuedPerformance[]> {
    return of(this.performances);
  }

  join(): Observable<QueueState> {
    return this.states;
  }

  leave(): Observable<void> {
    return of(undefined);
  }
}

export function queueState(changes: Partial<QueueState>): QueueState {
  return {
    status: 'WAITING',
    opensAt: null,
    position: null,
    peopleAhead: null,
    estimatedSeconds: null,
    token: null,
    expiresAt: null,
    graceSeconds: 300,
    ...changes,
  };
}
