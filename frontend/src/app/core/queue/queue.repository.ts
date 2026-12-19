import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';

export type QueueStatus =
  /** The performance has no queue: go and buy. */
  | 'OPEN'
  /** Joined before the sale opened; a draw decides the order. */
  | 'WAITING_ROOM'
  | 'WAITING'
  | 'ADMITTED'
  | 'SOLD_OUT'
  | 'CLOSED'
  /** Never joined, or lost the place or the turn. */
  | 'NOT_JOINED'
  /** The queue cannot be reached; nobody buys without a turn. */
  | 'UNAVAILABLE';

/** What the signed-in user sees of the queue of one performance. */
export interface QueueState {
  status: QueueStatus;
  opensAt: string | null;
  /** People ahead of the user, plus the user. */
  position: number | null;
  peopleAhead: number | null;
  estimatedSeconds: number | null;
  /** Proof of the turn, sent with the purchase. Only when admitted. */
  token: string | null;
  expiresAt: string | null;
  /** How long a place is kept for who disconnects. */
  graceSeconds: number;
}

/** A performance that is sold through a queue. */
export interface QueuedPerformance {
  eventId: string;
  performanceId: string;
  opensAt: string | null;
}

export interface QueueRepository {
  queued(): Observable<QueuedPerformance[]>;
  /**
   * Takes a place (or returns to it) and reports every change. Completes once there is nothing
   * left to wait for.
   */
  join(eventId: string, performanceId: string): Observable<QueueState>;
  leave(eventId: string, performanceId: string): Observable<void>;
}

export const QUEUE_REPOSITORY = new InjectionToken<QueueRepository>('QueueRepository');
