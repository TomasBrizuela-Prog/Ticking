import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { shortDate } from '../data/http/published-event';
import {
  BackofficeOrder,
  EventDraft,
  EventStatus,
  ProducerEvent,
  SalesDashboard,
  VenueOption,
} from './backoffice.models';
import { ProducerRepository } from './backoffice.repositories';
import { MockProducerRepository } from './mock-producer.repository';

interface EventRow {
  id: string;
  name: string;
  venueName: string;
  startsAt: string | null;
  status: EventStatus;
}

/**
 * Events and venues come from the backend. Sales figures and orders are still sample data:
 * there are no real orders yet.
 */
@Injectable()
export class HttpProducerRepository implements ProducerRepository {
  private readonly http = inject(HttpClient);
  private readonly samples = inject(MockProducerRepository);

  getEvents(): Observable<ProducerEvent[]> {
    return this.http.get<EventRow[]>('/api/producer/events').pipe(
      map((rows) =>
        rows.map((row) => ({
          id: row.id,
          name: row.name,
          venueName: row.venueName || 'Sin sala',
          dateLabel: row.startsAt ? shortDate(row.startsAt) : 'Sin fecha',
          status: row.status,
          sold: 0,
          capacity: 0,
        })),
      ),
    );
  }

  getDraft(eventId: string): Observable<EventDraft> {
    return this.http
      .get<Omit<EventDraft, 'id' | 'venueId'> & { venueId: string | null }>(this.url(eventId))
      .pipe(map((draft) => ({ ...draft, id: eventId, venueId: draft.venueId ?? '' })));
  }

  saveEvent(draft: EventDraft): Observable<EventDraft> {
    const { id, ...body } = draft;
    return this.http
      .put<EventDraft>(this.url(id), {
        ...body,
        venueId: draft.venueId || null,
        // A draft may have rows that are still empty.
        performances: draft.performances.filter((item) => item.date && item.time),
      })
      .pipe(map(() => draft));
  }

  getVenueOptions(): Observable<VenueOption[]> {
    return this.http.get<VenueOption[]>('/api/venues');
  }

  getDashboard(): Observable<SalesDashboard> {
    return this.samples.getDashboard();
  }

  getOrders(): Observable<BackofficeOrder[]> {
    return this.samples.getOrders();
  }

  resendTicket(orderId: string): Observable<BackofficeOrder> {
    return this.samples.resendTicket(orderId);
  }

  private url(eventId: string): string {
    return `/api/producer/events/${encodeURIComponent(eventId)}`;
  }
}
