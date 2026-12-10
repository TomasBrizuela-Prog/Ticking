import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, of, share, throwError } from 'rxjs';
import { categoriesFor } from '../categories';
import { Category, CityName, EventSummary, Movie, SearchFilters } from '../models';
import { DataError, EventsRepository } from '../repositories';
import { filterEvents } from '../search-events';
import { EventPresentation, PublishedEvent, toEventSummary } from './published-event';

type Rank = 'featuredRank' | 'popularRank';

/** The public catalog. If the backend cannot be reached, the lists come back empty. */
@Injectable()
export class CatalogEventsRepository implements EventsRepository {
  private readonly http = inject(HttpClient);
  /** The home page asks for several lists at once: they share one request. */
  private readonly all$ = this.http.get<PublishedEvent[]>('/api/events').pipe(
    catchError(() => of<PublishedEvent[]>([])),
    share(),
  );

  /** Events created by organizers, which have no place in the curated sections. */
  getPublished(): Observable<EventSummary[]> {
    return this.select((event) => !event.presentation);
  }

  getFeatured(): Observable<EventSummary[]> {
    return this.ranked('featuredRank');
  }

  getMostSearched(): Observable<EventSummary[]> {
    return this.ranked('popularRank');
  }

  getThisWeek(city: CityName): Observable<EventSummary[]> {
    return this.select((event) => event.city === city && !event.presentation?.movie);
  }

  getCategories(): Observable<Category[]> {
    return this.select(() => true).pipe(map(categoriesFor));
  }

  getMovies(): Observable<Movie[]> {
    return this.all$.pipe(
      map((events) =>
        events.flatMap((event) => {
          const movie = event.presentation?.movie;
          return movie
            ? [{ id: event.id, title: event.name, poster: toEventSummary(event).poster, ...movie }]
            : [];
        }),
      ),
    );
  }

  search(filters: SearchFilters): Observable<EventSummary[]> {
    return this.select(() => true).pipe(map((events) => filterEvents(events, filters)));
  }

  getById(id: string): Observable<EventSummary> {
    return this.http.get<PublishedEvent>(`/api/events/${encodeURIComponent(id)}`).pipe(
      map(toEventSummary),
      catchError(() => throwError(() => new DataError('NOT_FOUND'))),
    );
  }

  /** Soonest first, as the backend sends them. */
  private select(keep: (event: PublishedEvent) => boolean): Observable<EventSummary[]> {
    return this.all$.pipe(map((events) => events.filter(keep).map(toEventSummary)));
  }

  private ranked(rank: Rank): Observable<EventSummary[]> {
    const position = (presentation: EventPresentation | null | undefined) => presentation?.[rank];
    return this.all$.pipe(
      map((events) =>
        events
          .filter((event) => position(event.presentation) !== undefined)
          .sort((a, b) => position(a.presentation)! - position(b.presentation)!)
          .map(toEventSummary),
      ),
    );
  }
}
