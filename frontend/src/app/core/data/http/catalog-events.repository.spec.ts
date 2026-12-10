import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { MOCK_LATENCY } from '../mock/mock-latency';
import { EVENTS_REPOSITORY } from '../repositories';
import { provideCatalog } from './provide-catalog';
import { PublishedEvent, toEventSummary } from './published-event';

const PUBLISHED: PublishedEvent = {
  id: '3f2a9c1e-5b7d-4e8a-9f10-2c6d8b4a1e55',
  name: 'Mi show',
  category: 'teatro',
  description: 'Una obra',
  flyerUrl: null,
  venueId: 'gran-rex',
  venueName: 'Teatro Gran Rex',
  city: 'CABA',
  performances: ['2027-05-02T00:00:00Z'],
  prices: [
    { zoneId: 'platea', zoneName: 'Platea', price: 3_300_000 },
    { zoneId: 'pullman', zoneName: 'Pullman', price: 1_100_000 },
  ],
};

describe('CatalogEventsRepository', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        ...provideCatalog(),
        { provide: MOCK_LATENCY, useValue: 0 },
      ],
    });
  });

  const repository = () => TestBed.inject(EVENTS_REPOSITORY);
  const server = () => TestBed.inject(HttpTestingController);

  it('shows the cheapest final price and the date in Argentina', () => {
    const summary = toEventSummary(PUBLISHED);

    expect(summary.fromPrice).toBe(1_100_000);
    // Midnight UTC is still the previous evening in Argentina.
    expect(summary.dateLabel).toContain('1 may');
    expect(summary.zonePrices?.map((zone) => zone.id)).toEqual(['platea', 'pullman']);
  });

  it('lists published events together with the samples', async () => {
    const search = firstValueFrom(repository().search({ text: 'mi show' }));
    server().expectOne('/api/events').flush([PUBLISHED]);

    expect((await search).map((event) => event.id)).toEqual([PUBLISHED.id]);
  });

  it('still shows the samples when the backend is down', async () => {
    const search = firstValueFrom(repository().search({}));
    server().expectOne('/api/events').error(new ProgressEvent('error'));

    expect((await search).length).toBeGreaterThan(0);
  });

  it('reads a published event from the backend and a sample one locally', async () => {
    const published = firstValueFrom(repository().getById(PUBLISHED.id));
    server().expectOne(`/api/events/${PUBLISHED.id}`).flush(PUBLISHED);

    expect((await published).name).toBe('Mi show');
    expect((await firstValueFrom(repository().getById('bad-bunny'))).id).toBe('bad-bunny');
    server().verify();
  });
});
