import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { provideTestData } from '../../../testing/venue-fixtures';
import { emptyDraft } from '../../features/producer/event-wizard';
import { HttpProducerRepository } from './http-producer.repository';
import { MockProducerRepository } from './mock-producer.repository';

describe('HttpProducerRepository', () => {
  let repository: HttpProducerRepository;
  let server: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        ...provideTestData(),
        MockProducerRepository,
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

  it('labels events that have no date or venue yet', async () => {
    const events = firstValueFrom(repository.getEvents());
    server
      .expectOne('/api/producer/events')
      .flush([{ id: 'abc', name: 'Borrador', venueName: '', startsAt: null, status: 'draft' }]);

    expect((await events)[0]).toMatchObject({ venueName: 'Sin sala', dateLabel: 'Sin fecha' });
  });
});
