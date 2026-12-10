import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import { AccessToken, AuthProviders, Credentials, CurrentUser, Registration } from './auth.models';

/** Authentication API. The refresh token never appears here: it lives in an HttpOnly cookie. */
export interface AuthRepository {
  login(credentials: Credentials): Observable<AccessToken>;
  register(registration: Registration): Observable<AccessToken>;
  refresh(): Observable<AccessToken>;
  logout(): Observable<void>;
  me(): Observable<CurrentUser>;
  providers(): Observable<AuthProviders>;
}

export const AUTH_REPOSITORY = new InjectionToken<AuthRepository>('AuthRepository');

export type AuthErrorCode = 'invalidCredentials' | 'emailTaken' | 'sessionExpired' | 'unavailable';

export class AuthError extends Error {
  constructor(readonly code: AuthErrorCode) {
    super(code);
    this.name = 'AuthError';
  }
}
