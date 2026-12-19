import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { tap } from 'rxjs';

const DEFAULT_WAIT_SECONDS = 60;

/** Until when the backend asked to wait, in epoch milliseconds. */
@Injectable({ providedIn: 'root' })
export class RateLimitState {
  readonly retryAt = signal<number | null>(null);

  limited(seconds: number): void {
    this.retryAt.set(Date.now() + seconds * 1000);
  }

  dismiss(): void {
    this.retryAt.set(null);
  }
}

/** The wait asked by a 429, in its header or in the problem detail. */
function waitSeconds(error: HttpErrorResponse): number {
  const asked = Number(error.headers.get('Retry-After') ?? error.error?.retryAfter);
  return asked > 0 ? Math.ceil(asked) : DEFAULT_WAIT_SECONDS;
}

export const rateLimitInterceptor: HttpInterceptorFn = (request, next) => {
  const state = inject(RateLimitState);
  return next(request).pipe(
    tap({
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 429) {
          state.limited(waitSeconds(error));
        }
      },
    }),
  );
};
