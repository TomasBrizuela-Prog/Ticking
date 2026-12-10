import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Status } from './status';

describe('Status', () => {
  let fixture: ComponentFixture<Status>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Status],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(Status);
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

    expect(statusText()).toContain('En línea');
  });

  it('shows that the backend is unavailable when the request fails', async () => {
    http.expectOne('/api/health').flush(null, { status: 503, statusText: 'Service Unavailable' });
    await fixture.whenStable();

    expect(statusText()).toContain('No disponible');
  });
});
