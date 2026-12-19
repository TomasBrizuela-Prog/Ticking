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
        return rows.map((row) => {
          const performances = sales.performances.filter((item) => item.eventId === row.id);
          return {
            id: row.id,
            name: row.name,
            venueName: row.venueName || 'Sin sala',
            dateLabel: row.startsAt ? shortDate(row.startsAt) : 'Sin fecha',
            status: row.status,
            sold: sum(performances, (item) => item.sold),
            capacity: sum(performances, (item) => item.capacity),
            performances: performances.map((item) => ({
              id: item.performanceId,
              dateLabel: shortDate(item.startsAt),
              sold: item.sold,
              capacity: item.capacity,
            })),
          };
        });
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

  uploadFlyer(file: File): Observable<{ url: string }> {
    const body = new FormData();
    body.append('file', file);
    return this.http.post<{ url: string }>('/api/producer/flyers', body);
  }

  getDashboard(): Observable<SalesDashboard> {
    return forkJoin([this.http.get<EventRow[]>('/api/producer/events'), this.getSales()]).pipe(
      map(([rows, sales]) => ({
        ticketsSold: sum(sales.performances, (item) => item.sold),
        revenue: sum(sales.performances, (item) => item.net),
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
