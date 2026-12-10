import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';

export type QueueState =
  | {
      status: 'waiting';
      /** People ahead of the user, plus the user. */
      position: number;
      estimatedMinutes: number;
      /** From 0 (just arrived) to 1 (next). */
      progress: number;
    }
  | { status: 'admitted' }
  | { status: 'soldOut' };

export interface QueueRepository {
  /** Joins the queue of an event (or returns to it) and reports every change. */
  join(eventId: string): Observable<QueueState>;
}

export const QUEUE_REPOSITORY = new InjectionToken<QueueRepository>('QueueRepository');
