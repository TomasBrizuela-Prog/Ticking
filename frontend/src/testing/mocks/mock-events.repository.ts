import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Category, CityName, EventSummary, Movie, SearchFilters } from '../../app/core/data/models';
import { filterEvents } from '../../app/core/data/search-events';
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
  return event;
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
    return respond(this.latency, () => EVENTS.filter((event) => event.city === city));
  }

  getCategories(): Observable<Category[]> {
    return respond(this.latency, () => CATEGORIES);
  }

  getMovies(): Observable<Movie[]> {
    return respond(this.latency, () => MOVIES);
  }

  search(filters: SearchFilters): Observable<EventSummary[]> {
    return respond(this.latency, () =>
      filterEvents([...EVENTS, ...MOVIES.map(movieAsEvent)], filters),
    );
  }

  getById(id: string): Observable<EventSummary> {
    return respond(this.latency, () => findMockEvent(id));
  }
}
