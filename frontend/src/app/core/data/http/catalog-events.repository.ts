import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, forkJoin, map, Observable, of, throwError } from 'rxjs';
import { MockEventsRepository } from '../mock/mock-events.repository';
import { Category, CityName, EventSummary, Movie, SearchFilters } from '../models';
import { DataError, EventsRepository } from '../repositories';
import { filterEvents } from '../search-events';
import { PublishedEvent, toEventSummary } from './published-event';

/** Events published by organizers have a UUID; the sample ones have a readable id. */
const PUBLISHED_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * The public catalog: events published in the backend next to the sample content. If the
 * backend cannot be reached, the site still shows the samples.
 */
@Injectable()
export class CatalogEventsRepository implements EventsRepository {
  private readonly http = inject(HttpClient);
  private readonly samples = inject(MockEventsRepository);

  getPublished(): Observable<EventSummary[]> {
    return this.http.get<PublishedEvent[]>('/api/events').pipe(
      map((events) => events.map(toEventSummary)),
      catchError(() => of([])),
    );
  }

  getFeatured(): Observable<EventSummary[]> {
    return this.samples.getFeatured();
  }

  getMostSearched(): Observable<EventSummary[]> {
    return this.samples.getMostSearched();
  }

  getThisWeek(city: CityName): Observable<EventSummary[]> {
    return forkJoin([this.getPublished(), this.samples.getThisWeek(city)]).pipe(
      map(([published, samples]) => [
        ...published.filter((event) => event.city === city),
        ...samples,
      ]),
    );
  }

  getCategories(): Observable<Category[]> {
    return this.samples.getCategories();
  }

  getMovies(): Observable<Movie[]> {
    return this.samples.getMovies();
  }

  search(filters: SearchFilters): Observable<EventSummary[]> {
    return forkJoin([this.getPublished(), this.samples.search(filters)]).pipe(
      map(([published, samples]) =>
        [...filterEvents(published, filters), ...samples].sort((a, b) =>
          a.startsAt.localeCompare(b.startsAt),
        ),
      ),
    );
  }

  getById(id: string): Observable<EventSummary> {
    if (!PUBLISHED_ID.test(id)) {
      return this.samples.getById(id);
    }
    return this.http.get<PublishedEvent>(`/api/events/${id}`).pipe(
      map(toEventSummary),
      catchError(() => throwError(() => new DataError('NOT_FOUND'))),
    );
  }
}
