import { inject, Injectable } from '@angular/core';
import { map, mergeMap, Observable } from 'rxjs';
import { generateVenue } from '../../venue/venue-generator';
import { VenueLayout } from '../../venue/venue-layout';
import { EventSummary, Order, PaymentRequest, PurchaseSummary, Ticket } from '../models';
import { DataError, OrdersRepository, VENUES_REPOSITORY } from '../repositories';
import { MockDatabase } from './mock-database';
import { findMockEvent } from './mock-events.repository';
import { MOCK_LATENCY, respond } from './mock-latency';
import { createTicketToken } from './ticket-token';

/** Share of the base price charged as service fee. It is already inside every price. */
const SERVICE_FEE_RATE = 0.1;
const TIME_ZONE = 'America/Argentina/Cordoba';

const DATE_FORMAT = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: TIME_ZONE,
});

const TIME_FORMAT = new Intl.DateTimeFormat('es-AR', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: TIME_ZONE,
});

/** "Sábado 13 de marzo de 2027, 21 h" */
export function formatWhen(startsAt: string): string {
  const date = new Date(startsAt);
  const day = DATE_FORMAT.format(date).replace(',', '');
  const time = TIME_FORMAT.format(date).replace(/:00$/, '').replace(':', '.');
  return `${day.charAt(0).toUpperCase()}${day.slice(1)}, ${time} h`;
}

export function serviceFeeIncludedIn(total: number): number {
  return Math.round((total * SERVICE_FEE_RATE) / (1 + SERVICE_FEE_RATE) / 100) * 100;
}

@Injectable()
export class MockOrdersRepository implements OrdersRepository {
  private readonly database = inject(MockDatabase);
  private readonly venues = inject(VENUES_REPOSITORY);
  private readonly latency = inject(MOCK_LATENCY);

  createOrder(holdId: string): Observable<Order> {
    return respond(this.latency, () => {
      const existing = [...this.database.orders.values()].find((order) => order.holdId === holdId);
      if (existing) {
        return existing;
      }
      const hold = this.database.holds.get(holdId);
      if (!hold || this.database.getActiveHold(hold.eventId)?.id !== holdId) {
        throw new DataError('HOLD_EXPIRED');
      }
      const order: Order = {
        id: this.database.nextId('order'),
        holdId,
        eventId: hold.eventId,
        seats: hold.seats,
        total: hold.total,
        serviceFee: serviceFeeIncludedIn(hold.total),
        status: 'pending',
        expiresAt: hold.expiresAt,
      };
      this.database.orders.set(order.id, order);
      return order;
    });
  }

  getOrder(orderId: string): Observable<Order> {
    return respond(this.latency, () => this.requireOrder(orderId));
  }

  pay(orderId: string, payment: PaymentRequest): Observable<Order> {
    return respond(this.latency, () => this.requireOrder(orderId)).pipe(
      mergeMap((order) => {
        const event = findMockEvent(order.eventId);
        return this.venues
          .getSpec(event.venueId)
          .pipe(map((spec) => this.settle(orderId, payment, event, generateVenue(spec))));
      }),
    );
  }

  getMyTickets(): Observable<Ticket[]> {
    return respond(this.latency, () => this.database.getTickets());
  }

  getMyPurchases(): Observable<PurchaseSummary[]> {
    return respond(this.latency, () => {
      const byOrder = new Map<string, Ticket[]>();
      for (const ticket of this.database.getTickets()) {
        byOrder.set(ticket.orderId, [...(byOrder.get(ticket.orderId) ?? []), ticket]);
      }
      return [...byOrder].map(([id, tickets]) => this.summarize(id, tickets)).reverse();
    });
  }

  private summarize(id: string, tickets: Ticket[]): PurchaseSummary {
    const [first] = tickets;
    // Seeded and past orders are not kept in memory: estimate them from the event price.
    const total =
      this.database.orders.get(id)?.total ??
      findMockEvent(first.eventId).fromPrice * tickets.length;
    return {
      id,
      eventId: first.eventId,
      eventName: first.eventName,
      whenLabel: first.whenLabel,
      venue: first.venue,
      total,
      serviceFee: serviceFeeIncludedIn(total),
      tickets,
    };
  }

  private requireOrder(orderId: string): Order {
    const order = this.database.orders.get(orderId);
    if (!order) {
      throw new DataError('NOT_FOUND');
    }
    return order;
  }

  private settle(
    orderId: string,
    payment: PaymentRequest,
    event: EventSummary,
    layout: VenueLayout,
  ): Order {
    const order = this.requireOrder(orderId);
    if (order.status === 'paid') {
      return order;
    }
    if (this.database.getActiveHold(order.eventId)?.id !== order.holdId) {
      throw new DataError('HOLD_EXPIRED');
    }
    const status = payment.simulateRejection ? 'rejected' : 'paid';
    const updated: Order = { ...order, status };
    this.database.orders.set(orderId, updated);
    if (status === 'paid') {
      this.database.addTickets(this.issueTickets(updated, event, layout, payment.buyerEmail));
      this.database.releaseHold(order.holdId);
    }
    return updated;
  }

  private issueTickets(
    order: Order,
    event: EventSummary,
    layout: VenueLayout,
    buyerEmail: string,
  ): Ticket[] {
    return order.seats.map((seat, index) => {
      const id = `${order.id}-${index + 1}`;
      const sector = layout.sectors.find((candidate) => candidate.name === seat.sectorName);
      return {
        id,
        orderId: order.id,
        eventId: event.id,
        eventName: event.name,
        startsAt: event.startsAt,
        whenLabel: formatWhen(event.startsAt),
        dateLabel: event.dateLabel,
        venue: event.venue,
        seatId: seat.seatId,
        sectorName: seat.sectorName,
        row: seat.row,
        number: seat.number,
        gate: sector?.gate ?? 'A',
        buyerEmail,
        token: createTicketToken(id, event.id, seat.seatId),
      };
    });
  }
}
