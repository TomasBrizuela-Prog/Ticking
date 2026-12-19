import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { forkJoin, map, Observable } from 'rxjs';
import { shortDate } from '../data/http/published-event';
import {
  BackofficeOrder,
  CancellationImpact,
  EventLocks,
  Performance,
  ScheduledPerformance,
  SellerAccount,
  Settlement,
  EventDraft,
  EventStatus,
  ProducerEvent,
  SalesDashboard,
  VenueOption,
} from './backoffice.models';
import { ProducerRepository } from './backoffice.repositories';
import {
  SalesReport,
  SoldOrder,
  sum,
  toBackofficeOrder,
  toDayValues,
  toSettlements,
} from './sales';

interface EventRow {
  id: string;
  name: string;
  venueName: string;
  startsAt: string | null;
  status: EventStatus | 'cancelled';
  performances: ScheduledPerformance[];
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
            schedule: row.performances,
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

  getSettlements(): Observable<Settlement[]> {
    return this.getSales().pipe(map(toSettlements));
  }

  getLocks(eventId: string): Observable<EventLocks> {
    return this.http.get<EventLocks>(`${this.url(eventId)}/locks`);
  }

  getImpact(eventId: string, performanceId?: string): Observable<CancellationImpact> {
    const params: Record<string, string> = performanceId ? { performanceId } : {};
    return this.http.get<CancellationImpact>(`${this.url(eventId)}/impact`, { params });
  }

  cancel(eventId: string, performanceId?: string): Observable<void> {
    return this.http.post<void>(`${this.url(eventId)}/cancellation`, {
      performanceId: performanceId ?? null,
    });
  }

  reschedule(eventId: string, performanceId: string, when: Performance): Observable<void> {
    const performance = encodeURIComponent(performanceId);
    return this.http.post<void>(
      `${this.url(eventId)}/performances/${performance}/reschedule`,
      when,
    );
  }

  getSellerAccounts(): Observable<SellerAccount[]> {
    return this.http.get<SellerAccount[]>('/api/producer/payments/sellers');
  }

  connectSeller(organizationId: string): Observable<string> {
    return this.http
      .post<{ url: string }>(`${this.sellerUrl(organizationId)}/authorization`, {})
      .pipe(map((response) => response.url));
  }

  completeConnection(code: string, state: string): Observable<SellerAccount> {
    return this.http.post<SellerAccount>('/api/producer/payments/callback', { code, state });
  }

  disconnectSeller(organizationId: string): Observable<void> {
    return this.http.delete<void>(this.sellerUrl(organizationId));
  }

  private sellerUrl(organizationId: string): string {
    return `/api/producer/payments/sellers/${encodeURIComponent(organizationId)}`;
  }

  private getSales(): Observable<SalesReport> {
    return this.http.get<SalesReport>('/api/producer/sales');
  }

  private url(eventId: string): string {
    return `/api/producer/events/${encodeURIComponent(eventId)}`;
  }
}
