import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { authInterceptor } from './auth.interceptor';
import { AUTH_REPOSITORY } from './auth.repository';
import { AuthService } from './auth.service';
import { MOCK_PASSWORD, MockAuthRepository } from '../../../testing/mocks/mock-auth.repository';

const UNAUTHORIZED = { status: 401, statusText: 'Unauthorized' };

describe('authInterceptor', () => {
  let http: HttpClient;
  let server: HttpTestingController;
  let repository: MockAuthRepository;
  let auth: AuthService;

  beforeEach(async () => {
    localStorage.clear();
    repository = new MockAuthRepository();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: AUTH_REPOSITORY, useValue: repository },
      ],
    });
    http = TestBed.inject(HttpClient);
    server = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    await firstValueFrom(auth.login({ email: 'admin@ticking.local', password: MOCK_PASSWORD }));
  });

  afterEach(() => server.verify());

  const authorization = (url: string) => server.expectOne(url).request.headers.get('Authorization');

  it('adds the access token to API calls', () => {
    http.get('/api/me').subscribe();

    expect(authorization('/api/me')).toBe(`Bearer ${auth.accessToken}`);
  });

  it('never sends the token to auth endpoints, assets or other origins', () => {
    for (const url of ['/api/auth/refresh', '/assets/a.json', 'https://example.com/api/me']) {
      http.get(url).subscribe();

      expect(authorization(url)).toBeNull();
    }
  });

  it('refreshes silently and repeats a rejected call once', () => {
    const expired = auth.accessToken;
    let body: unknown;
    http.get('/api/me').subscribe((response) => (body = response));

    server.expectOne('/api/me').flush(null, UNAUTHORIZED);
    const retry = server.expectOne('/api/me');
    retry.flush({ ok: true });

    expect(retry.request.headers.get('Authorization')).toBe(`Bearer ${auth.accessToken}`);
    expect(auth.accessToken).not.toBe(expired);
    expect(body).toEqual({ ok: true });
  });

  it('does not loop when the repeated call is rejected too', () => {
    let status = 0;
    http.get('/api/me').subscribe({ error: (error) => (status = error.status) });

    server.expectOne('/api/me').flush(null, UNAUTHORIZED);
    server.expectOne('/api/me').flush(null, UNAUTHORIZED);

    expect(status).toBe(401);
  });

  it('signs out and goes to login when the session cannot be refreshed', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await firstValueFrom(repository.logout());
    let failed = false;
    http.get('/api/me').subscribe({ error: () => (failed = true) });

    server.expectOne('/api/me').flush(null, UNAUTHORIZED);

    expect(failed).toBe(true);
    expect(auth.isAuthenticated()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/login'], expect.anything());
  });

  it('passes other errors through without refreshing', () => {
    const refresh = vi.spyOn(repository, 'refresh');
    let status = 0;
    http.get('/api/admin/users').subscribe({ error: (error) => (status = error.status) });

    server.expectOne('/api/admin/users').flush(null, { status: 403, statusText: 'Forbidden' });

    expect(status).toBe(403);
    expect(refresh).not.toHaveBeenCalled();
  });
});
