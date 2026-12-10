import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { forkJoin, map, Observable, of, switchMap } from 'rxjs';
import { StoredVenue } from '../data/http/catalog-venues.repository';
import { generateVenue } from '../venue/venue-generator';
import { VenueSpec } from '../venue/venue-spec';
import { AdminDashboard, BackofficeOrder, QueueSetting, VenueSummary } from './backoffice.models';
import { AdminRepository } from './backoffice.repositories';
import { MockAdminRepository } from './mock-admin.repository';

/** Venues come from the backend. Figures, orders and queues are still sample data. */
@Injectable()
export class HttpAdminRepository implements AdminRepository {
  private readonly http = inject(HttpClient);
  private readonly samples = inject(MockAdminRepository);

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
          seats: generateVenue(spec).seats.length,
        })),
      ),
    );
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
    return this.samples.getDashboard();
  }

  getOrders(): Observable<BackofficeOrder[]> {
    return this.samples.getOrders();
  }

  refund(orderId: string): Observable<BackofficeOrder> {
    return this.samples.refund(orderId);
  }

  getQueueSettings(): Observable<QueueSetting[]> {
    return this.samples.getQueueSettings();
  }

  saveQueueSetting(setting: QueueSetting): Observable<QueueSetting> {
    return this.samples.saveQueueSetting(setting);
  }
}
