import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, forkJoin } from 'rxjs';
import { EVENTS_REPOSITORY } from '../repositories';
import { provideCatalog } from './provide-catalog';
import { PublishedEvent, toEventSummary } from './published-event';

const ORGANIZER_EVENT: PublishedEvent = {
  id: '3f2a9c1e-5b7d-4e8a-9f10-2c6d8b4a1e55',
  name: 'Mi show',
  category: 'teatro',
  description: 'Una obra',
  flyerUrl: null,
  venueId: 'gran-rex',
  venueName: 'Teatro Gran Rex',
  city: 'CABA',
  performances: [{ id: 'first', startsAt: '2027-05-02T00:00:00Z' }],
  prices: [
    { zoneId: 'platea', zoneName: 'Platea', price: 3_300_000 },
    { zoneId: 'pullman', zoneName: 'Pullman', price: 1_100_000 },
  ],
};

function curated(id: string, featuredRank?: number): PublishedEvent {
  return {
    ...ORGANIZER_EVENT,
    id,
    name: id,
    category: 'recitales',
    presentation: { shortName: id.toUpperCase(), featuredRank },
  };
}

const MOVIE: PublishedEvent = {
  ...ORGANIZER_EVENT,
  id: 'movie',
  name: 'Una película',
  category: 'cine',
  presentation: { movie: { genreLabel: 'Épica', showtimes: ['17:15'] } },
};

const ALL = [ORGANIZER_EVENT, curated('second', 2), curated('first', 1), MOVIE];

describe('CatalogEventsRepository', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), ...provideCatalog()],
    });
  });

  const repository = () => TestBed.inject(EVENTS_REPOSITORY);
  const server = () => TestBed.inject(HttpTestingController);

  it('shows the cheapest final price and the date in Argentina', () => {
    const summary = toEventSummary(ORGANIZER_EVENT);

    expect(summary.fromPrice).toBe(1_100_000);
    // Midnight UTC is still the previous evening in Argentina.
    expect(summary.dateLabel).toContain('1 may');
    expect(summary.zonePrices?.map((zone) => zone.id)).toEqual(['platea', 'pullman']);
  });

  it('builds every home section from a single request', async () => {
    const sections = firstValueFrom(
      forkJoin({
        featured: repository().getFeatured(),
        published: repository().getPublished(),
        movies: repository().getMovies(),
        categories: repository().getCategories(),
      }),
    );
    server().expectOne('/api/events').flush(ALL);
    const { featured, published, movies, categories } = await sections;

    expect(featured.map((event) => event.shortName)).toEqual(['FIRST', 'SECOND']);
    expect(published.map((event) => event.id)).toEqual([ORGANIZER_EVENT.id]);
    expect(movies.map((movie) => movie.title)).toEqual(['Una película']);
    expect(categories.find((category) => category.id === 'recitales')?.countLabel).toBe('2 shows');
    server().verify();
  });

  it('searches the published events', async () => {
    const search = firstValueFrom(repository().search({ text: 'mi show' }));
    server().expectOne('/api/events').flush(ALL);

    expect((await search).map((event) => event.id)).toEqual([ORGANIZER_EVENT.id]);
  });

  it('shows empty lists when the backend is down', async () => {
    const search = firstValueFrom(repository().search({}));
    server().expectOne('/api/events').error(new ProgressEvent('error'));

    expect(await search).toEqual([]);
  });

  it('says an unknown event was not found', async () => {
    const missing = firstValueFrom(repository().getById('nope'));
    server().expectOne('/api/events/nope').flush(null, { status: 404, statusText: 'Not Found' });

    await expect(missing).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
