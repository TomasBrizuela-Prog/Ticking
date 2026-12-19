import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { QueueAccess } from './queue-access';

/** The header the backend reads turns from. */
export const QUEUE_HEADER = 'X-Queue-Token';

const PURCHASE_URL = /^\/api\/(holds|orders)(\/|\?|$)/;

/** Sends the turns with the purchase requests, and drops them once the backend refuses them. */
export const queueInterceptor: HttpInterceptorFn = (request, next) => {
  if (!PURCHASE_URL.test(request.url)) {
    return next(request);
  }
  const access = inject(QueueAccess);
  const tokens = access.tokens();
  const sent = tokens.length
    ? request.clone({ setHeaders: { [QUEUE_HEADER]: tokens.join(',') } })
    : request;
  return next(sent).pipe(
    tap({
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse && error.error?.code === 'QUEUE_REQUIRED') {
          access.forgetAll();
        }
      },
    }),
  );
};
