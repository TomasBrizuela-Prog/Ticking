import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  provideRouter,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Permission } from './auth.models';
import { adminHomeGuard, permissionGuard } from './auth.guards';
import { AUTH_REPOSITORY } from './auth.repository';
import { AuthService } from './auth.service';
import { MOCK_PASSWORD, MockAuthRepository } from '../../../testing/mocks/mock-auth.repository';

describe('permissionGuard', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AUTH_REPOSITORY, useClass: MockAuthRepository }],
    });
  });

  const signIn = (email: string) =>
    firstValueFrom(TestBed.inject(AuthService).login({ email, password: MOCK_PASSWORD }));

  function run(permission?: Permission): string | boolean {
    const result = TestBed.runInInjectionContext(() =>
      permissionGuard(permission)(
        {} as ActivatedRouteSnapshot,
        { url: '/admin/users' } as RouterStateSnapshot,
      ),
    );
    return result instanceof UrlTree
      ? TestBed.inject(Router).serializeUrl(result)
      : (result as boolean);
  }

  it('sends anonymous visitors to login and remembers where they were going', () => {
    expect(run('user:manage')).toBe('/login?returnUrl=%2Fadmin%2Fusers');
  });

  it('lets a user with the permission through', async () => {
    await signIn('admin@ticking.local');

    expect(run('user:manage')).toBe(true);
  });

  it('shows the 403 page to a user without the permission', async () => {
    await signIn('producer@ticking.local');

    expect(run('user:manage')).toBe('/403');
  });

  it('sends the admin from the home page to their panel, and nobody else', async () => {
    const home = () =>
      TestBed.runInInjectionContext(() =>
        adminHomeGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
      );

    expect(home()).toBe(true);

    await signIn('producer@ticking.local');
    expect(home()).toBe(true);

    await signIn('admin@ticking.local');
    expect(TestBed.inject(Router).serializeUrl(home() as UrlTree)).toBe('/admin');
  });

  it('only requires a session when no permission is given', async () => {
    await signIn('customer@ticking.local');

    expect(run()).toBe(true);
  });
});
