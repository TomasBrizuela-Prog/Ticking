import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { provideTestData } from '../../../testing/venue-fixtures';
import { emptyDraft } from '../../features/producer/event-wizard';
import { HttpProducerRepository } from './http-producer.repository';

describe('HttpProducerRepository', () => {
  let repository: HttpProducerRepository;
  let server: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        ...provideTestData(),
        HttpProducerRepository,
      ],
    });
    repository = TestBed.inject(HttpProducerRepository);
    server = TestBed.inject(HttpTestingController);
  });

  it('saves a draft under its own id, leaving out unfinished performances', () => {
    const draft = { ...emptyDraft('abc'), name: 'Mi show' };

    repository.saveEvent(draft).subscribe();
    const request = server.expectOne('/api/producer/events/abc').request;

    expect(request.method).toBe('PUT');
    expect(request.body).toMatchObject({ name: 'Mi show', venueId: null, performances: [] });
  });

  it('adds the sales of each event and counts only what the producer receives', async () => {
    const dashboard = firstValueFrom(repository.getDashboard());
    server
      .expectOne('/api/producer/events')
      .flush([{ id: 'abc', name: 'Show', venueName: 'Sala', startsAt: null, status: 'published' }]);
    server.expectOne('/api/producer/sales').flush({
      performances: [
        {
          eventId: 'abc',
          performanceId: 'first',
          name: 'Show',
          startsAt: '2027-05-02T00:00:00Z',
          sold: 2,
          capacity: 10,
          revenue: 2_200_000,
          net: 2_000_000,
        },
      ],
      days: [{ date: '2027-03-06', tickets: 2 }],
      sectors: [],
    });

    expect(await dashboard).toMatchObject({
      ticketsSold: 2,
      revenue: 2_000_000,
      activeEvents: 1,
      salesPerDay: [{ label: 'Sáb', value: 2 }],
    });
  });

  it('labels events that have no date or venue yet', async () => {
    const events = firstValueFrom(repository.getEvents());
    server
      .expectOne('/api/producer/events')
      .flush([{ id: 'abc', name: 'Borrador', venueName: '', startsAt: null, status: 'draft' }]);
    server.expectOne('/api/producer/sales').flush({ performances: [], days: [], sectors: [] });

    expect((await events)[0]).toMatchObject({ venueName: 'Sin sala', dateLabel: 'Sin fecha' });
  });
});

describe('HttpProducerRepository with several performances', () => {
  it('adds them up per show and keeps each one', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), HttpProducerRepository],
    });
    const events = firstValueFrom(TestBed.inject(HttpProducerRepository).getEvents());
    const server = TestBed.inject(HttpTestingController);
    server
      .expectOne('/api/producer/events')
      .flush([{ id: 'abc', name: 'Show', venueName: 'Sala', startsAt: null, status: 'published' }]);
    const row = { eventId: 'abc', name: 'Show', capacity: 10, revenue: 0, net: 0 };
    server.expectOne('/api/producer/sales').flush({
      performances: [
        { ...row, performanceId: 'first', startsAt: '2027-05-02T00:00:00Z', sold: 2 },
        { ...row, performanceId: 'second', startsAt: '2027-05-03T00:00:00Z', sold: 5 },
      ],
      days: [],
      sectors: [],
    });

    const [event] = await events;

    expect(event).toMatchObject({ sold: 7, capacity: 20 });
    expect(event.performances.map((performance) => performance.sold)).toEqual([2, 5]);
  });
});
