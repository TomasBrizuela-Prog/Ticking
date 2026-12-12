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
  confirmEmail(token: string): Observable<void>;
  /** Needs a session, unlike the rest of the account links. */
  resendVerification(): Observable<void>;
  /** Succeeds whether or not there is an account with that e-mail. */
  requestPasswordReset(email: string): Observable<void>;
  resetPassword(token: string, password: string): Observable<void>;
}

export const AUTH_REPOSITORY = new InjectionToken<AuthRepository>('AuthRepository');

export type AuthErrorCode =
  | 'invalidCredentials'
  | 'emailTaken'
  | 'sessionExpired'
  | 'invalidLink'
  | 'tooSoon'
  | 'unavailable';

export class AuthError extends Error {
  constructor(readonly code: AuthErrorCode) {
    super(code);
    this.name = 'AuthError';
  }
}
