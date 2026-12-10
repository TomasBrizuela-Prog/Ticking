import { inject, Injectable } from '@angular/core';
import { forkJoin, map, Observable } from 'rxjs';
import { MOCK_LATENCY, respond } from '../data/mock/mock-latency';
import { DataError, VENUES_REPOSITORY } from '../data/repositories';
import {
  BackofficeOrder,
  EventDraft,
  ProducerEvent,
  SalesDashboard,
  VenueOption,
} from './backoffice.models';
import { ProducerRepository } from './backoffice.repositories';
import {
  ORDERS,
  PRODUCER_EVENTS,
  PRODUCER_ORDER_COUNT,
  SALES_PER_DAY,
} from './mock-backoffice.data';

const VENUE_IDS = ['monumental', 'quality-arena', 'gran-rex', 'cinema-room-1'];

const DATE_LABEL = new Intl.DateTimeFormat('es-AR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

@Injectable()
export class MockProducerRepository implements ProducerRepository {
  private readonly latency = inject(MOCK_LATENCY);
  private readonly venues = inject(VENUES_REPOSITORY);
  private readonly events = [...PRODUCER_EVENTS];
  private readonly drafts = new Map<string, EventDraft>();
  private readonly orders = ORDERS.slice(0, PRODUCER_ORDER_COUNT);

  getDashboard(): Observable<SalesDashboard> {
    return respond(this.latency, () => ({
      ticketsSold: this.events.reduce((total, event) => total + event.sold, 0),
      revenue: 382_450_000_000,
      activeEvents: this.events.filter((event) => event.status === 'published').length,
      occupancy: [
        { sector: 'Campo de pie', sold: 3820, capacity: 4000 },
        { sector: 'Platea baja', sold: 7400, capacity: 9000 },
        { sector: 'Platea San Martín media', sold: 8100, capacity: 12000 },
        { sector: 'Platea San Martín alta', sold: 9900, capacity: 13000 },
        { sector: 'Platea Belgrano alta', sold: 9200, capacity: 14000 },
      ],
      salesPerDay: SALES_PER_DAY,
      funnel: [
        { step: 'Vieron el show', count: 124_000 },
        { step: 'Eligieron asientos', count: 61_300 },
        { step: 'Llegaron al pago', count: 49_100 },
        { step: 'Compraron', count: 44_600 },
      ],
    }));
  }

  getEvents(): Observable<ProducerEvent[]> {
    return respond(this.latency, () => [...this.events]);
  }

  getDraft(eventId: string): Observable<EventDraft> {
    return respond(this.latency, () => {
      const saved = this.drafts.get(eventId);
      if (saved) {
        return saved;
      }
      const event = this.events.find((candidate) => candidate.id === eventId);
      if (!event) {
        throw new DataError('NOT_FOUND');
      }
      return {
        id: event.id,
        name: event.name,
        category: 'recitales',
        description: '',
        flyerUrl: null,
        performances: [{ date: '2027-03-13', time: '21:00' }],
        venueId: 'monumental',
        prices: [],
        status: event.status,
      };
    });
  }

  saveEvent(draft: EventDraft): Observable<EventDraft> {
    return respond(this.latency, () => {
      this.drafts.set(draft.id, draft);
      const index = this.events.findIndex((event) => event.id === draft.id);
      const previous = this.events[index];
      const summary: ProducerEvent = {
        id: draft.id,
        name: draft.name,
        venueName: previous?.venueName ?? draft.venueId,
        dateLabel: DATE_LABEL.format(new Date(`${draft.performances[0].date}T12:00:00Z`)),
        status: draft.status,
        sold: previous?.sold ?? 0,
        capacity: previous?.capacity ?? 0,
      };
      if (index >= 0) {
        this.events[index] = summary;
      } else {
        this.events.push(summary);
      }
      return draft;
    });
  }

  getVenueOptions(): Observable<VenueOption[]> {
    return forkJoin(VENUE_IDS.map((id) => this.venues.getSpec(id))).pipe(
      map((specs) =>
        specs.map(({ id, name, zones }) => ({
          id,
          name,
          zones: zones.map((zone) => ({ id: zone.id, name: zone.name })),
        })),
      ),
    );
  }

  getOrders(): Observable<BackofficeOrder[]> {
    return respond(this.latency, () => [...this.orders]);
  }

  resendTicket(orderId: string): Observable<BackofficeOrder> {
    return respond(this.latency, () => {
      const order = this.orders.find((candidate) => candidate.id === orderId);
      if (!order) {
        throw new DataError('NOT_FOUND');
      }
      return order;
    });
  }
}
