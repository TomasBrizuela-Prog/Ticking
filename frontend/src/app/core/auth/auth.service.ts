import { computed, inject, Injectable, signal } from '@angular/core';
import { catchError, finalize, map, Observable, of, shareReplay, switchMap, tap } from 'rxjs';
import { AccessToken, Credentials, CurrentUser, Permission, Registration } from './auth.models';
import { AUTH_REPOSITORY } from './auth.repository';

/** Remembers that there may be a session, so anonymous visits do not try to refresh one. */
const SESSION_HINT_KEY = 'ticking.session';

/**
 * Who is signed in. The access token is kept in memory only; after a reload it is obtained
 * again with the refresh cookie.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly repository = inject(AUTH_REPOSITORY);
  private readonly currentUser = signal<CurrentUser | null>(null);
  private token: string | null = null;
  private refreshing: Observable<string> | null = null;

  readonly user = this.currentUser.asReadonly();
  readonly isAuthenticated = computed(() => this.currentUser() !== null);
  readonly roles = computed(() => this.currentUser()?.roles ?? []);
  readonly permissions = computed<ReadonlySet<Permission>>(
    () => new Set(this.currentUser()?.permissions ?? []),
  );

  get accessToken(): string | null {
    return this.token;
  }

  /** For the UI only: the backend checks every request on its own. */
  has(permission: Permission): boolean {
    return this.permissions().has(permission);
  }

  login(credentials: Credentials): Observable<CurrentUser> {
    return this.start(this.repository.login(credentials));
  }

  register(registration: Registration): Observable<CurrentUser> {
    return this.start(this.repository.register(registration));
  }

  /** Reads the account again, after something about it may have changed. */
  reloadUser(): Observable<CurrentUser> {
    return this.loadUser();
  }

  confirmEmail(token: string): Observable<void> {
    return this.repository.confirmEmail(token).pipe(
      switchMap(() =>
        this.isAuthenticated()
          ? this.loadUser().pipe(
              map(() => undefined),
              // The address is verified even if the account cannot be read right now.
              catchError(() => of(undefined)),
            )
          : of(undefined),
      ),
    );
  }

  resendVerification(): Observable<void> {
    return this.repository.resendVerification();
  }

  requestPasswordReset(email: string): Observable<void> {
    return this.repository.requestPasswordReset(email);
  }

  /** The new password closes every session, this one included. */
  resetPassword(token: string, password: string): Observable<void> {
    return this.repository.resetPassword(token, password).pipe(tap(() => this.clear()));
  }

  /** Recovers the session after a reload or after returning from Google. */
  resume(): Observable<CurrentUser> {
    return this.refresh().pipe(switchMap(() => this.loadUser()));
  }

  /** Runs on startup. Never fails: without a session the visitor is simply anonymous. */
  restore(): Observable<void> {
    if (!readHint()) {
      return of(undefined);
    }
    return this.resume().pipe(
      map(() => undefined),
      catchError(() => {
        this.clear();
        return of(undefined);
      }),
    );
  }

  /** Gets a new access token. Concurrent callers share a single request. */
  refresh(): Observable<string> {
    this.refreshing ??= this.repository.refresh().pipe(
      map(({ accessToken }) => (this.token = accessToken)),
      finalize(() => (this.refreshing = null)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.refreshing;
  }

  logout(): Observable<void> {
    return this.repository.logout().pipe(
      // Signing out locally must work even if the server cannot be reached.
      catchError(() => of(undefined)),
      tap(() => this.clear()),
    );
  }

  /** Forgets the session without calling the server, when it is already gone. */
  clear(): void {
    this.token = null;
    this.currentUser.set(null);
    writeHint(false);
  }

  private start(request: Observable<AccessToken>): Observable<CurrentUser> {
    return request.pipe(
      tap(({ accessToken }) => (this.token = accessToken)),
      switchMap(() => this.loadUser()),
    );
  }

  private loadUser(): Observable<CurrentUser> {
    return this.repository.me().pipe(
      tap((user) => {
        this.currentUser.set(user);
        writeHint(true);
      }),
    );
  }
}

function readHint(): boolean {
  try {
    return localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function writeHint(active: boolean): void {
  try {
    if (active) {
      localStorage.setItem(SESSION_HINT_KEY, '1');
    } else {
      localStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // Without storage the session just does not survive a reload.
  }
}
