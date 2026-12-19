import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { forkJoin, map, Observable, of, switchMap } from 'rxjs';
import { StoredVenue } from '../data/http/catalog-venues.repository';
import { PublishedEvent, shortDate, toEventSummary } from '../data/http/published-event';
import { EventSummary } from '../data/models';
import { DataError } from '../data/repositories';
import { generateVenue } from '../venue/venue-generator';
import { capacityOf } from '../venue/venue-layout';
import { VenueSpec } from '../venue/venue-spec';
import {
  AdminDashboard,
  AuditFilters,
  AuditPage,
  BackofficeOrder,
  QueueSetting,
  Settlement,
  VenueSummary,
} from './backoffice.models';
import { AdminRepository } from './backoffice.repositories';
import { QUEUE_SETTINGS } from '../queue/queue-settings';
import {
  SalesReport,
  SoldOrder,
  sum,
  toBackofficeOrder,
  toDayValues,
  toSettlements,
} from './sales';

const TOP_EVENTS = 4;

/** Venues, sales and orders come from the backend. The virtual queue is still simulated. */
@Injectable()
export class HttpAdminRepository implements AdminRepository {
  private readonly http = inject(HttpClient);
  private queues = [...QUEUE_SETTINGS];

  getVenues(): Observable<VenueSummary[]> {
    return this.http.get<{ id: string }[]>('/api/venues').pipe(
      switchMap((list) =>
        list.length ? forkJoin(list.map(({ id }) => this.getVenue(id))) : of([]),
      ),
      map((specs) =>
        specs.map((spec) => ({
          id: spec.id,
          name: spec.name,
          kind: spec.generator,
          capacity: capacityOf(generateVenue(spec)),
        })),
      ),
    );
  }

  getFeatured(): Observable<EventSummary[]> {
    return this.http
      .get<PublishedEvent[]>('/api/admin/home/featured')
      .pipe(map((events) => events.map(toEventSummary)));
  }

  saveFeatured(eventIds: string[]): Observable<EventSummary[]> {
    return this.http
      .put<PublishedEvent[]>('/api/admin/home/featured', { eventIds })
      .pipe(map((events) => events.map(toEventSummary)));
  }

  getVenue(venueId: string): Observable<VenueSpec> {
    return this.http
      .get<StoredVenue>(`/api/venues/${encodeURIComponent(venueId)}`)
      .pipe(map(({ spec, city }) => ({ ...spec, city })));
  }

  saveVenue(spec: VenueSpec): Observable<VenueSpec> {
    return this.http
      .put<StoredVenue>(`/api/admin/venues/${encodeURIComponent(spec.id)}`, {
        city: spec.city ?? 'CABA',
        spec,
      })
      .pipe(map((stored) => stored.spec));
  }

  getDashboard(): Observable<AdminDashboard> {
    return this.http.get<SalesReport>('/api/admin/sales').pipe(
      map((sales) => ({
        revenue: sum(sales.performances, (item) => item.revenue),
        ticketsSold: sum(sales.performances, (item) => item.sold),
        salesPerDay: toDayValues(sales.days),
        topEvents: sales.performances
          .filter((item) => item.sold > 0)
          .sort((a, b) => b.sold - a.sold)
          .slice(0, TOP_EVENTS)
          .map(({ name, startsAt, sold, capacity }) => ({
            name: `${name} · ${shortDate(startsAt)}`,
            sold,
            capacity,
          })),
      })),
    );
  }

  getOrders(): Observable<BackofficeOrder[]> {
    return this.http
      .get<SoldOrder[]>('/api/admin/orders')
      .pipe(map((orders) => orders.map(toBackofficeOrder)));
  }

  refund(orderId: string): Observable<BackofficeOrder> {
    return this.http.post(`/api/admin/orders/${encodeURIComponent(orderId)}/refund`, {}).pipe(
      switchMap(() => this.getOrders()),
      map((orders) => {
        const refunded = orders.find((order) => order.id === orderId);
        if (!refunded) {
          throw new DataError('NOT_FOUND');
        }
        return refunded;
      }),
    );
  }

  getSettlements(): Observable<Settlement[]> {
    return this.http.get<SalesReport>('/api/admin/sales').pipe(map(toSettlements));
  }

  getAudit(filters: AuditFilters, page: number): Observable<AuditPage> {
    let params = new HttpParams().set('page', page);
    for (const [name, value] of Object.entries(filters)) {
      if (value) {
        params = params.set(name, value);
      }
    }
    return this.http.get<AuditPage>('/api/admin/audit', { params });
  }

  getQueueSettings(): Observable<QueueSetting[]> {
    return of(this.queues);
  }

  saveQueueSetting(setting: QueueSetting): Observable<QueueSetting> {
    this.queues = this.queues.map((candidate) =>
      candidate.performanceId === setting.performanceId ? setting : candidate,
    );
    return of(setting);
  }
}
