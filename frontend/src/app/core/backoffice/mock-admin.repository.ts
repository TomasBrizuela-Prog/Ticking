import { inject, Injectable } from '@angular/core';
import { forkJoin, map, Observable, of } from 'rxjs';
import { MOCK_LATENCY, respond } from '../data/mock/mock-latency';
import { DataError, VENUES_REPOSITORY } from '../data/repositories';
import { generateVenue } from '../venue/venue-generator';
import { VenueSpec } from '../venue/venue-spec';
import { AdminDashboard, BackofficeOrder, QueueSetting, VenueSummary } from './backoffice.models';
import { AdminRepository } from './backoffice.repositories';
import { ORDERS, QUEUE_SETTINGS, SALES_PER_DAY } from './mock-backoffice.data';

const VENUE_IDS = ['monumental', 'gran-rex', 'cinema-room-1'];

@Injectable()
export class MockAdminRepository implements AdminRepository {
  private readonly latency = inject(MOCK_LATENCY);
  private readonly venues = inject(VENUES_REPOSITORY);
  /** Venues created or edited in this session. */
  private readonly saved = new Map<string, VenueSpec>();
  private orders = [...ORDERS];
  private queues = [...QUEUE_SETTINGS];

  getDashboard(): Observable<AdminDashboard> {
    return respond(this.latency, () => ({
      revenue: 914_300_000_000,
      ticketsSold: 112_480,
      publishedEvents: 16,
      organizations: 7,
      salesPerDay: SALES_PER_DAY.map((day) => ({ ...day, value: day.value * 3 })),
      topEvents: [
        { name: 'Bad Bunny: World Tour', sold: 38_420, capacity: 52_000 },
        { name: 'River Plate vs. Boca Juniors', sold: 49_100, capacity: 52_000 },
        { name: 'Cosquín Rock', sold: 18_300, capacity: 30_000 },
        { name: 'Dua Lipa: Radical Optimism', sold: 6_180, capacity: 9_000 },
      ],
    }));
  }

  getVenues(): Observable<VenueSummary[]> {
    const ids = [...new Set([...VENUE_IDS, ...this.saved.keys()])];
    return forkJoin(ids.map((id) => this.getVenue(id))).pipe(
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
    const saved = this.saved.get(venueId);
    return saved ? of(saved) : this.venues.getSpec(venueId);
  }

  saveVenue(spec: VenueSpec): Observable<VenueSpec> {
    return respond(this.latency, () => {
      this.saved.set(spec.id, spec);
      return spec;
    });
  }

  getOrders(): Observable<BackofficeOrder[]> {
    return respond(this.latency, () => this.orders);
  }

  refund(orderId: string): Observable<BackofficeOrder> {
    return respond(this.latency, () => {
      const order = this.orders.find((candidate) => candidate.id === orderId);
      if (!order) {
        throw new DataError('NOT_FOUND');
      }
      const refunded: BackofficeOrder = { ...order, state: 'refunded' };
      this.orders = this.orders.map((candidate) =>
        candidate.id === orderId ? refunded : candidate,
      );
      return refunded;
    });
  }

  getQueueSettings(): Observable<QueueSetting[]> {
    return respond(this.latency, () => this.queues);
  }

  saveQueueSetting(setting: QueueSetting): Observable<QueueSetting> {
    return respond(this.latency, () => {
      this.queues = this.queues.map((candidate) =>
        candidate.performanceId === setting.performanceId ? setting : candidate,
      );
      return setting;
    });
  }
}
