import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { RateLimitNotice } from '../../shared/rate-limit-notice/rate-limit-notice';
import { rateLimitInterceptor } from './rate-limit';

describe('rate limiting', () => {
  it('tells how long to wait after a 429', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([rateLimitInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    const fixture = TestBed.createComponent(RateLimitNotice);
    TestBed.inject(HttpClient)
      .post('/api/auth/login', {})
      .subscribe({ error: () => undefined });

    TestBed.inject(HttpTestingController)
      .expectOne('/api/auth/login')
      .flush(
        { code: 'RATE_LIMITED' },
        { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '90' } },
      );
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Probá de nuevo en 2 minutos');
  });
});
