import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, of, throwError } from 'rxjs';
import { categoriesFor } from '../categories';
import {
  Category,
  CategoryId,
  CityName,
  EventPage,
  EventSummary,
  Movie,
  SearchFilters,
} from '../models';
import { DataError, EventsRepository } from '../repositories';
import { PublishedEvent, toEventSummary } from './published-event';

export const PAGE_SIZE = 12;

interface PublishedPage {
  items: PublishedEvent[];
  page: number;
  size: number;
  total: number;
}

/**
 * The public catalog. The backend filters, ranks and hides finished events; if it cannot be
 * reached, the lists come back empty.
 */
@Injectable()
export class CatalogEventsRepository implements EventsRepository {
  private readonly http = inject(HttpClient);

  getPublished(): Observable<EventSummary[]> {
    const params = new HttpParams().set('organizers', true).set('sort', 'newest');
    return this.page(params).pipe(map((page) => page.items));
  }

  getFeatured(): Observable<EventSummary[]> {
    return this.list('/api/events/featured');
  }

  getMostSearched(): Observable<EventSummary[]> {
    return this.list('/api/events/most-searched');
  }

  getThisWeek(city: CityName): Observable<EventSummary[]> {
    return this.list('/api/events/this-week', { city });
  }

  getCategories(): Observable<Category[]> {
    return this.http.get<{ category: CategoryId; count: number }[]>('/api/events/categories').pipe(
      catchError(() => of([])),
      map(categoriesFor),
    );
  }

  getMovies(): Observable<Movie[]> {
    return this.http.get<PublishedEvent[]>('/api/events/movies').pipe(
      catchError(() => of<PublishedEvent[]>([])),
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

  search(filters: SearchFilters, page = 0): Observable<EventPage> {
    let params = new HttpParams().set('page', page);
    for (const [name, value] of Object.entries(filters)) {
      if (value !== undefined && value !== '') {
        params = params.set(name, value);
      }
    }
    return this.page(params);
  }

  getById(id: string): Observable<EventSummary> {
    return this.http.get<PublishedEvent>(`/api/events/${encodeURIComponent(id)}`).pipe(
      map(toEventSummary),
      catchError(() => throwError(() => new DataError('NOT_FOUND'))),
    );
  }

  private page(params: HttpParams): Observable<EventPage> {
    return this.http
      .get<PublishedPage>('/api/events', { params: params.set('size', PAGE_SIZE) })
      .pipe(
        map((page) => ({ ...page, items: page.items.map(toEventSummary) })),
        catchError(() => of({ items: [], page: 0, size: PAGE_SIZE, total: 0 })),
      );
  }

  private list(url: string, params: Record<string, string> = {}): Observable<EventSummary[]> {
    return this.http.get<PublishedEvent[]>(url, { params }).pipe(
      map((events) => events.map(toEventSummary)),
      catchError(() => of<EventSummary[]>([])),
    );
  }
}
