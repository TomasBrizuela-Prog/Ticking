import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject, Injector } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth.service';

function withToken(request: HttpRequest<unknown>, token: string): HttpRequest<unknown> {
  return request.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
}

/**
 * Adds the access token to API calls. When one is rejected because the token expired, it
 * refreshes silently and repeats the call once.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  // The auth endpoints use the refresh cookie, and other origins must never see the token.
  if (!request.url.startsWith('/api/') || request.url.startsWith('/api/auth/')) {
    return next(request);
  }
  // AuthService depends on HttpClient, so it is resolved lazily to avoid a cycle.
  const injector = inject(Injector);
  const router = inject(Router);
  const auth = injector.get(AuthService);
  const token = auth.accessToken;

  return next(token ? withToken(request, token) : request).pipe(
    catchError((error: unknown) => {
      if (!token || !(error instanceof HttpErrorResponse) || error.status !== 401) {
        return throwError(() => error);
      }
      return auth.refresh().pipe(
        catchError(() => {
          auth.clear();
          void router.navigate(['/login'], { queryParams: { returnUrl: router.url } });
          return throwError(() => error);
        }),
        switchMap((fresh) => next(withToken(request, fresh))),
      );
    }),
  );
};
