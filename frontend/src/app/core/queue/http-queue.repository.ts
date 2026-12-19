import {
  HttpClient,
  HttpDownloadProgressEvent,
  HttpErrorResponse,
  HttpEventType,
} from '@angular/common/http';
import { inject, Injectable, InjectionToken } from '@angular/core';
import {
  catchError,
  concat,
  defer,
  exhaustMap,
  filter,
  from,
  mergeMap,
  Observable,
  of,
  repeat,
  switchMap,
  takeWhile,
  throwError,
  timer,
} from 'rxjs';
import { QueuedPerformance, QueueRepository, QueueState, QueueStatus } from './queue.repository';
import { readEvents } from './sse';

/** How often the state is asked for when the stream is not available. */
export const QUEUE_POLL_MS = new InjectionToken<number>('QUEUE_POLL_MS', {
  factory: () => 5000,
});

const STILL_WAITING: QueueStatus[] = ['WAITING_ROOM', 'WAITING', 'UNAVAILABLE'];

const UNAVAILABLE: QueueState = {
  status: 'UNAVAILABLE',
  opensAt: null,
  position: null,
  peopleAhead: null,
  estimatedSeconds: null,
  token: null,
  expiresAt: null,
  graceSeconds: 0,
};

/** Whether asking again later may work: no connection, or the queue is down. */
function isTemporary(error: unknown): boolean {
  return error instanceof HttpErrorResponse && (error.status === 0 || error.status >= 500);
}

@Injectable()
export class HttpQueueRepository implements QueueRepository {
  private readonly http = inject(HttpClient);
  private readonly pollMs = inject(QUEUE_POLL_MS);

  queued(): Observable<QueuedPerformance[]> {
    return this.http.get<QueuedPerformance[]>('/api/queues');
  }

  join(eventId: string, performanceId: string): Observable<QueueState> {
    const url = `/api/queue/${eventId}/${performanceId}`;
    return this.enter(url).pipe(takeWhile((state) => STILL_WAITING.includes(state.status), true));
  }

  leave(eventId: string, performanceId: string): Observable<void> {
    return this.http.delete<void>(`/api/queue/${eventId}/${performanceId}`);
  }

  private enter(url: string): Observable<QueueState> {
    return defer(() => this.http.post<QueueState>(url, {})).pipe(
      switchMap((first) => concat(of(first), this.updates(url))),
      catchError((error: unknown) =>
        isTemporary(error)
          ? concat(of(UNAVAILABLE), timer(this.pollMs).pipe(switchMap(() => this.enter(url))))
          : throwError(() => error),
      ),
    );
  }

  /** Server-sent events, or polling when the stream fails. */
  private updates(url: string): Observable<QueueState> {
    return this.stream(`${url}/stream`).pipe(
      // The server ends a stream after a while: open another one.
      repeat({ delay: this.pollMs }),
      catchError(() => this.poll(url)),
    );
  }

  /**
   * HttpClient instead of EventSource, which cannot send the access token; this way the
   * interceptor adds it and renews it like in any other request.
   */
  private stream(url: string): Observable<QueueState> {
    return defer(() => {
      let read = 0;
      return this.http
        .get(url, { observe: 'events', responseType: 'text', reportDownloadProgress: true })
        .pipe(
          filter((event) => event.type === HttpEventType.DownloadProgress),
          mergeMap((event) => {
            const text = (event as HttpDownloadProgressEvent).partialText ?? '';
            const { events, next } = readEvents<QueueState>(text, read);
            read = next;
            return from(events);
          }),
        );
    });
  }

  private poll(url: string): Observable<QueueState> {
    return timer(this.pollMs, this.pollMs).pipe(
      exhaustMap(() =>
        this.http.get<QueueState>(url).pipe(catchError(() => of<QueueState>(UNAVAILABLE))),
      ),
    );
  }
}
