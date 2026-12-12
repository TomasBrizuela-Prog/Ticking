import { InjectionToken } from '@angular/core';
import { defer, map, Observable, of, timer } from 'rxjs';

/** Simulated network latency in milliseconds. Tests set it to 0. */
export const MOCK_LATENCY = new InjectionToken<number>('MockLatency', {
  providedIn: 'root',
  factory: () => 220,
});

/**
 * Runs `work` after the simulated latency. Side effects happen when the response "arrives",
 * so unsubscribing early cancels them, like an aborted request.
 */
export function respond<T>(latency: number, work: () => T): Observable<T> {
  return latency > 0 ? timer(latency).pipe(map(work)) : defer(() => of(work()));
}
