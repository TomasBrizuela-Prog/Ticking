import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import {
  Category,
  CityName,
  EventPage,
  EventSummary,
  Movie,
  SearchFilters,
} from '../../app/core/data/models';
import { DataError, EventsRepository } from '../../app/core/data/repositories';
import {
  CATEGORIES,
  EVENTS,
  FEATURED_IDS,
  MOST_SEARCHED_IDS,
  movieAsEvent,
  MOVIES,
} from './mock-events.data';
import { MOCK_LATENCY, respond } from './mock-latency';

export function findMockEvent(id: string): EventSummary {
  const movie = MOVIES.find((candidate) => candidate.id === id);
  const event = movie ? movieAsEvent(movie) : EVENTS.find((candidate) => candidate.id === id);
  if (!event) {
    throw new DataError('NOT_FOUND');
  }
  // The sample events have a single performance.
  return { ...event, performances: [{ id: performanceIdOf(event.id), startsAt: event.startsAt }] };
}

export function performanceIdOf(eventId: string): string {
  return `${eventId}-1`;
}

@Injectable()
export class MockEventsRepository implements EventsRepository {
  private readonly latency = inject(MOCK_LATENCY);

  getPublished(): Observable<EventSummary[]> {
    return respond(this.latency, () => []);
  }

  getFeatured(): Observable<EventSummary[]> {
    return respond(this.latency, () => FEATURED_IDS.map(findMockEvent));
  }

  getMostSearched(): Observable<EventSummary[]> {
    return respond(this.latency, () => MOST_SEARCHED_IDS.map(findMockEvent));
  }

  getThisWeek(city: CityName): Observable<EventSummary[]> {
    return respond(this.latency, () =>
      EVENTS.filter((event) => event.city === city).map((event) => findMockEvent(event.id)),
    );
  }

  getCategories(): Observable<Category[]> {
    return respond(this.latency, () => CATEGORIES);
  }

  getMovies(): Observable<Movie[]> {
    return respond(this.latency, () => MOVIES);
  }

  /** Enough filtering for component tests: the real rules live in the backend. */
  search(filters: SearchFilters, page = 0): Observable<EventPage> {
    const all = [...EVENTS, ...MOVIES.map(movieAsEvent)].map((event) => findMockEvent(event.id));
    return respond(this.latency, () => {
      const items = all.filter(
        (event) =>
          (!filters.city || event.city === filters.city) &&
          (!filters.category || event.category === filters.category),
      );
      return { items, page, size: items.length, total: items.length };
    });
  }

  getById(id: string): Observable<EventSummary> {
    return respond(this.latency, () => findMockEvent(id));
  }
}
