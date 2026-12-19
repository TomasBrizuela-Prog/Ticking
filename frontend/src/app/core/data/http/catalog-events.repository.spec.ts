import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { EVENTS_REPOSITORY } from '../repositories';
import { provideCatalog } from './provide-catalog';
import { PublishedEvent, toEventSummary } from './published-event';

const EVENT: PublishedEvent = {
  id: '3f2a9c1e-5b7d-4e8a-9f10-2c6d8b4a1e55',
  name: 'Mi show',
  category: 'teatro',
  description: 'Una obra',
  flyerUrl: '/api/files/flyers/abc.webp',
  thumbnailUrl: '/api/files/flyers/abc-thumb.webp',
  doorsOpen: '19:30',
  venueId: 'gran-rex',
  venueName: 'Teatro Gran Rex',
  city: 'CABA',
  performances: [{ id: 'first', startsAt: '2027-05-02T00:00:00Z' }],
  prices: [
    { zoneId: 'platea', zoneName: 'Platea', price: 3_300_000 },
    { zoneId: 'pullman', zoneName: 'Pullman', price: 1_100_000 },
  ],
};

describe('CatalogEventsRepository', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), ...provideCatalog()],
    });
  });

  const repository = () => TestBed.inject(EVENTS_REPOSITORY);
  const server = () => TestBed.inject(HttpTestingController);

  it('shows the cheapest final price and the date in Argentina', () => {
    const summary = toEventSummary(EVENT);

    expect(summary.fromPrice).toBe(1_100_000);
    // Midnight UTC is still the previous evening in Argentina.
    expect(summary.dateLabel).toContain('1 may');
    expect(summary.zonePrices?.map((zone) => zone.id)).toEqual(['platea', 'pullman']);
    expect(summary.poster.thumbnailUrl).toBe('/api/files/flyers/abc-thumb.webp');
    expect(summary.doorsOpen).toBe('19:30');
  });

  it('sends every filter and the page to the server', async () => {
    const search = firstValueFrom(
      repository().search({ text: 'mi show', city: 'CABA', minPrice: 100, from: undefined }, 2),
    );
    const request = server().expectOne((candidate) => candidate.url === '/api/events');
    expect(request.request.params.keys().sort()).toEqual([
      'city',
      'minPrice',
      'page',
      'size',
      'text',
    ]);
    expect(request.request.params.get('page')).toBe('2');
    request.flush({ items: [EVENT], page: 2, size: 12, total: 25 });

    const page = await search;
    expect(page.total).toBe(25);
    expect(page.items.map((event) => event.id)).toEqual([EVENT.id]);
  });

  it('counts the events of each category', async () => {
    const categories = firstValueFrom(repository().getCategories());
    server()
      .expectOne('/api/events/categories')
      .flush([{ category: 'recitales', count: 2 }]);

    expect((await categories).find((category) => category.id === 'recitales')?.countLabel).toBe(
      '2 shows',
    );
  });

  it('shows empty lists when the backend is down', async () => {
    const search = firstValueFrom(repository().search({}));
    server()
      .expectOne((candidate) => candidate.url === '/api/events')
      .error(new ProgressEvent('error'));

    expect((await search).items).toEqual([]);
  });

  it('says an unknown event was not found', async () => {
    const missing = firstValueFrom(repository().getById('nope'));
    server().expectOne('/api/events/nope').flush(null, { status: 404, statusText: 'Not Found' });

    await expect(missing).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
