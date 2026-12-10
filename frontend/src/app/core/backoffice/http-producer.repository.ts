import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { forkJoin, map, Observable } from 'rxjs';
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
import { SalesReport, SoldOrder, sum, toBackofficeOrder, toDayValues } from './sales';

interface EventRow {
  id: string;
  name: string;
  venueName: string;
  startsAt: string | null;
  status: EventStatus;
}

/** Everything is limited by the backend to the events of the producer's organizations. */
@Injectable()
export class HttpProducerRepository implements ProducerRepository {
  private readonly http = inject(HttpClient);

  getEvents(): Observable<ProducerEvent[]> {
    return forkJoin([this.http.get<EventRow[]>('/api/producer/events'), this.getSales()]).pipe(
      map(([rows, sales]) => {
        const sold = new Map(sales.events.map((event) => [event.eventId, event]));
        return rows.map((row) => ({
          id: row.id,
          name: row.name,
          venueName: row.venueName || 'Sin sala',
          dateLabel: row.startsAt ? shortDate(row.startsAt) : 'Sin fecha',
          status: row.status,
          sold: sold.get(row.id)?.sold ?? 0,
          capacity: sold.get(row.id)?.capacity ?? 0,
        }));
      }),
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
    return forkJoin([this.http.get<EventRow[]>('/api/producer/events'), this.getSales()]).pipe(
      map(([rows, sales]) => ({
        ticketsSold: sum(sales.events, (event) => event.sold),
        revenue: sum(sales.events, (event) => event.net),
        activeEvents: rows.filter((row) => row.status === 'published').length,
        occupancy: sales.sectors,
        salesPerDay: toDayValues(sales.days),
      })),
    );
  }

  getOrders(): Observable<BackofficeOrder[]> {
    return this.http
      .get<SoldOrder[]>('/api/producer/orders')
      .pipe(map((orders) => orders.map(toBackofficeOrder)));
  }

  resendTickets(orderId: string): Observable<void> {
    return this.http.post<void>(`/api/producer/orders/${encodeURIComponent(orderId)}/resend`, {
      idempotencyKey: crypto.randomUUID(),
    });
  }

  private getSales(): Observable<SalesReport> {
    return this.http.get<SalesReport>('/api/producer/sales');
  }

  private url(eventId: string): string {
    return `/api/producer/events/${encodeURIComponent(eventId)}`;
  }
}
