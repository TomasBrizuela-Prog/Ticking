import { Injectable } from '@angular/core';
import { defer, Observable, of, throwError } from 'rxjs';
import {
  AccessToken,
  AuthProviders,
  Credentials,
  CurrentUser,
  Permission,
  Registration,
  Role,
} from '../../app/core/auth/auth.models';
import { AuthError, AuthRepository } from '../../app/core/auth/auth.repository';

const CUSTOMER: Permission[] = [
  'event:read',
  'order:create',
  'ticket:read:own',
  'account:manage:own',
];
const PRODUCER: Permission[] = [
  'event:create',
  'event:update:own',
  'performance:manage:own',
  'price:manage:own',
  'report:read:own',
  'order:read:own',
  'order:resend:own',
  'venue:read',
];
const ADMIN_ONLY: Permission[] = [
  'venue:manage',
  'user:manage',
  'role:assign',
  'order:refund',
  'report:read:all',
  'queue:manage',
  'home:curate',
];

/** Mirrors the backend mapping. It only feeds this mock: the real one comes from /api/me. */
export const MOCK_PERMISSIONS: Record<Role, Permission[]> = {
  CUSTOMER,
  STAFF: [...CUSTOMER, 'ticket:validate'],
  PRODUCER: [...CUSTOMER, ...PRODUCER],
  ADMIN: [...CUSTOMER, 'ticket:validate', ...PRODUCER, ...ADMIN_ONLY],
};

export const MOCK_PASSWORD = 'ticking-local';

export function mockUser(role: Role, email = `${role.toLowerCase()}@ticking.local`): CurrentUser {
  return {
    id: `mock-${role.toLowerCase()}`,
    email,
    displayName: role.charAt(0) + role.slice(1).toLowerCase(),
    emailVerified: true,
    roles: role === 'CUSTOMER' ? ['CUSTOMER'] : ['CUSTOMER', role],
    permissions: MOCK_PERMISSIONS[role],
    organizations: role === 'PRODUCER' ? [{ id: 'norte', name: 'Norte Producciones' }] : [],
  };
}

/** In-memory authentication for tests: one account per role, all with the same password. */
@Injectable()
export class MockAuthRepository implements AuthRepository {
  private readonly accounts = new Map<string, CurrentUser>(
    (['CUSTOMER', 'STAFF', 'PRODUCER', 'ADMIN'] as const).map((role) => {
      const user = mockUser(role);
      return [user.email, user];
    }),
  );
  private session: CurrentUser | null = null;
  private issued = 0;

  login({ email, password }: Credentials): Observable<AccessToken> {
    return defer(() => {
      const user = this.accounts.get(email.toLowerCase());
      if (!user || password !== MOCK_PASSWORD) {
        return throwError(() => new AuthError('invalidCredentials'));
      }
      this.session = user;
      return of(this.token());
    });
  }

  register({ email, displayName }: Registration): Observable<AccessToken> {
    return defer(() => {
      const key = email.toLowerCase();
      if (this.accounts.has(key)) {
        return throwError(() => new AuthError('emailTaken'));
      }
      const user = { ...mockUser('CUSTOMER', key), id: key, displayName, emailVerified: false };
      this.accounts.set(key, user);
      this.session = user;
      return of(this.token());
    });
  }

  refresh(): Observable<AccessToken> {
    return defer(() =>
      this.session ? of(this.token()) : throwError(() => new AuthError('sessionExpired')),
    );
  }

  logout(): Observable<void> {
    return defer(() => {
      this.session = null;
      return of(undefined);
    });
  }

  me(): Observable<CurrentUser> {
    return defer(() =>
      this.session ? of(this.session) : throwError(() => new AuthError('sessionExpired')),
    );
  }

  providers(): Observable<AuthProviders> {
    return of({ google: false });
  }

  /** The only link token that works here is "valid". */
  confirmEmail(token: string): Observable<void> {
    return defer(() => {
      if (token !== 'valid') {
        return throwError(() => new AuthError('invalidLink'));
      }
      if (this.session) {
        this.session = { ...this.session, emailVerified: true };
      }
      return of(undefined);
    });
  }

  resendVerification(): Observable<void> {
    return of(undefined);
  }

  requestPasswordReset(): Observable<void> {
    return of(undefined);
  }

  resetPassword(token: string): Observable<void> {
    return defer(() =>
      token === 'valid' ? of(undefined) : throwError(() => new AuthError('invalidLink')),
    );
  }

  private token(): AccessToken {
    this.issued++;
    return { accessToken: `mock-access-${this.issued}`, expiresIn: 900 };
  }
}
