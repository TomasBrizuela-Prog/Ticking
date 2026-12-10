import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Home } from './home';

describe('Home', () => {
  let fixture: ComponentFixture<Home>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(Home);
    http = TestBed.inject(HttpTestingController);
    TestBed.tick();
  });

  afterEach(() => http.verify());

  function statusText(): string {
    const element = fixture.nativeElement as HTMLElement;
    return element.querySelector('[role="status"]')?.textContent ?? '';
  }

  it('shows that the backend is up', async () => {
    http.expectOne('/api/health').flush({ status: 'UP', timestamp: '2026-01-01T00:00:00Z' });
    await fixture.whenStable();

    expect(statusText()).toContain('Up');
  });

  it('shows that the backend is unavailable when the request fails', async () => {
    http.expectOne('/api/health').flush(null, { status: 503, statusText: 'Service Unavailable' });
    await fixture.whenStable();

    expect(statusText()).toContain('Unavailable');
  });
});
