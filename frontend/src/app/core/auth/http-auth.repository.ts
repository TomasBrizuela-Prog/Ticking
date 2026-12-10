import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, firstValueFrom, from, Observable, throwError } from 'rxjs';
import { AccessToken, AuthProviders, Credentials, CurrentUser, Registration } from './auth.models';
import { AuthError, AuthErrorCode, AuthRepository } from './auth.repository';

const REFRESH_LOCK = 'ticking.refresh';

function mapError<T>(unauthorized: AuthErrorCode) {
  return catchError<T, Observable<never>>((error: unknown) => {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    const code = status === 401 ? unauthorized : status === 409 ? 'emailTaken' : 'unavailable';
    return throwError(() => new AuthError(code));
  });
}

@Injectable()
export class HttpAuthRepository implements AuthRepository {
  private readonly http = inject(HttpClient);

  login(credentials: Credentials): Observable<AccessToken> {
    return this.http
      .post<AccessToken>('/api/auth/login', credentials)
      .pipe(mapError('invalidCredentials'));
  }

  register(registration: Registration): Observable<AccessToken> {
    return this.http
      .post<AccessToken>('/api/auth/register', registration)
      .pipe(mapError('invalidCredentials'));
  }

  refresh(): Observable<AccessToken> {
    const request = this.http
      .post<AccessToken>('/api/auth/refresh', null)
      .pipe(mapError<AccessToken>('sessionExpired'));
    // Refresh tokens are single use. The lock stops two tabs from presenting the same one,
    // which the server would treat as theft.
    const locks = globalThis.navigator?.locks;
    return locks
      ? from(locks.request(REFRESH_LOCK, () => firstValueFrom(request)) as Promise<AccessToken>)
      : request;
  }

  logout(): Observable<void> {
    return this.http.post<void>('/api/auth/logout', null).pipe(mapError('sessionExpired'));
  }

  me(): Observable<CurrentUser> {
    return this.http.get<CurrentUser>('/api/me').pipe(mapError('sessionExpired'));
  }

  providers(): Observable<AuthProviders> {
    return this.http.get<AuthProviders>('/api/auth/providers').pipe(mapError('unavailable'));
  }
}
