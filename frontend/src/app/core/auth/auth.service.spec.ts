import { TestBed } from '@angular/core/testing';
import { firstValueFrom, Subject } from 'rxjs';
import { AccessToken } from './auth.models';
import { AUTH_REPOSITORY } from './auth.repository';
import { AuthService } from './auth.service';
import { MOCK_PASSWORD, MockAuthRepository } from '../../../testing/mocks/mock-auth.repository';

describe('AuthService', () => {
  let repository: MockAuthRepository;
  let auth: AuthService;

  beforeEach(() => {
    localStorage.clear();
    repository = new MockAuthRepository();
    TestBed.configureTestingModule({
      providers: [{ provide: AUTH_REPOSITORY, useValue: repository }],
    });
    auth = TestBed.inject(AuthService);
  });

  const login = (email: string) => firstValueFrom(auth.login({ email, password: MOCK_PASSWORD }));

  it('exposes the user, roles and permissions after signing in', async () => {
    await login('producer@ticking.local');

    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.roles()).toEqual(['CUSTOMER', 'PRODUCER']);
    expect(auth.has('event:create')).toBe(true);
    expect(auth.has('user:manage')).toBe(false);
    expect(auth.accessToken).toBeTruthy();
  });

  it('stays anonymous when the credentials are wrong', async () => {
    await expect(
      firstValueFrom(auth.login({ email: 'admin@ticking.local', password: 'nope' })),
    ).rejects.toMatchObject({ code: 'invalidCredentials' });

    expect(auth.isAuthenticated()).toBe(false);
  });

  it('forgets everything on logout', async () => {
    await login('admin@ticking.local');
    await firstValueFrom(auth.logout());

    expect(auth.user()).toBeNull();
    expect(auth.accessToken).toBeNull();
    expect(auth.permissions().size).toBe(0);
  });

  it('restores a previous session on startup', async () => {
    await login('staff@ticking.local');
    auth.clear();
    localStorage.setItem('ticking.session', '1');

    await firstValueFrom(auth.restore());

    expect(auth.user()?.email).toBe('staff@ticking.local');
  });

  it('does not try to refresh for a visitor who never signed in', async () => {
    const refresh = vi.spyOn(repository, 'refresh');

    await firstValueFrom(auth.restore());

    expect(refresh).not.toHaveBeenCalled();
  });

  it('shares one refresh between concurrent callers', () => {
    const response = new Subject<AccessToken>();
    const refresh = vi.spyOn(repository, 'refresh').mockReturnValue(response);
    const tokens: string[] = [];

    auth.refresh().subscribe((token) => tokens.push(token));
    auth.refresh().subscribe((token) => tokens.push(token));
    response.next({ accessToken: 'fresh', expiresIn: 900 });
    response.complete();

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(tokens).toEqual(['fresh', 'fresh']);
  });

  it('picks up the verified address after confirming the link', async () => {
    const service = TestBed.inject(AuthService);
    await firstValueFrom(
      service.register({ email: 'new@example.com', password: 'long-enough', displayName: 'New' }),
    );
    expect(service.user()?.emailVerified).toBe(false);

    await firstValueFrom(service.confirmEmail('valid'));

    expect(service.user()?.emailVerified).toBe(true);
  });

  it('forgets the session after resetting the password', async () => {
    const service = TestBed.inject(AuthService);
    await firstValueFrom(
      service.login({ email: 'customer@ticking.local', password: 'ticking-local' }),
    );

    await firstValueFrom(service.resetPassword('valid', 'a-new-password'));

    expect(service.isAuthenticated()).toBe(false);
  });
});
