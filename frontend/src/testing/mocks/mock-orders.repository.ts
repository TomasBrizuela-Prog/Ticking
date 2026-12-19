import { inject, Injectable } from '@angular/core';
import { map, mergeMap, Observable } from 'rxjs';
import { generateVenue } from '../../app/core/venue/venue-generator';
import { VenueLayout } from '../../app/core/venue/venue-layout';
import {
  EventSummary,
  Order,
  PaymentConfig,
  PaymentRequest,
  PurchaseSummary,
  Ticket,
  TransferOutcome,
} from '../../app/core/data/models';
import { formatWhen } from '../../app/core/data/format-when';
import {
  DataError,
  EVENTS_REPOSITORY,
  OrdersRepository,
  VENUES_REPOSITORY,
} from '../../app/core/data/repositories';
import { MockDatabase } from './mock-database';
import { findMockEvent } from './mock-events.repository';
import { MOCK_LATENCY, respond } from './mock-latency';
import { createTicketToken } from './ticket-token';

/** Share of the base price charged as service fee. It is already inside every price. */
const SERVICE_FEE_RATE = 0.1;
const STATUS_BY_OUTCOME = {
  approved: 'paid',
  rejected: 'rejected',
  pending: 'payment_pending',
} as const;

export function serviceFeeIncludedIn(total: number): number {
  return Math.round((total * SERVICE_FEE_RATE) / (1 + SERVICE_FEE_RATE) / 100) * 100;
}

@Injectable()
export class MockOrdersRepository implements OrdersRepository {
  private readonly database = inject(MockDatabase);
  private readonly venues = inject(VENUES_REPOSITORY);
  private readonly events = inject(EVENTS_REPOSITORY);
  private readonly latency = inject(MOCK_LATENCY);

  createOrder(holdId: string): Observable<Order> {
    return respond(this.latency, () => {
      const existing = [...this.database.orders.values()].find(
        (order) => order.holdId === holdId && order.status !== 'rejected',
      );
      if (existing) {
        return existing;
      }
      const hold = this.database.holds.get(holdId);
      if (!hold || this.database.getActiveHold(hold.performanceId)?.id !== holdId) {
        throw new DataError('HOLD_EXPIRED');
      }
      const order: Order = {
        id: this.database.nextId('order'),
        holdId,
        eventId: hold.eventId,
        performanceId: hold.performanceId,
        startsAt: findMockEvent(hold.eventId).startsAt,
        seats: hold.seats,
        standing: hold.standing,
        total: hold.total,
        serviceFee: serviceFeeIncludedIn(hold.total),
        amount: hold.total / 100,
        status: 'pending',
        paymentDetail: null,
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
      mergeMap((order) => this.events.getById(order.eventId)),
      mergeMap((event) =>
        this.venues
          .getSpec(event.venueId)
          .pipe(map((spec) => this.settle(orderId, payment, event, generateVenue(spec)))),
      ),
    );
  }

  /** A payment in process is approved the next time it is checked. */
  verifyPayment(orderId: string): Observable<Order> {
    const order = this.requireOrder(orderId);
    return order.status === 'payment_pending'
      ? this.pay(orderId, { buyerEmail: 'buyer@example.com', simulatedOutcome: 'approved' })
      : respond(this.latency, () => order);
  }

  getPaymentConfig(): Observable<PaymentConfig> {
    return respond(this.latency, () => ({ provider: 'simulated' as const }));
  }

  resendTickets(): Observable<void> {
    return respond(this.latency, () => undefined);
  }

  requestRefund(orderId: string): Observable<Order> {
    return this.getOrder(orderId);
  }

  transferTicket(): Observable<TransferOutcome> {
    return respond(this.latency, () => 'pending' as const);
  }

  cancelTransfer(): Observable<void> {
    return respond(this.latency, () => undefined);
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
    // Orders are not kept after a reload: add up the tickets. The seeded sample tickets
    // have no price, so those are estimated from the event.
    const total =
      this.database.orders.get(id)?.total ??
      tickets.reduce(
        (sum, ticket) => sum + (ticket.price ?? findMockEvent(ticket.eventId).fromPrice),
        0,
      );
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
    if (this.database.getActiveHold(order.performanceId)?.id !== order.holdId) {
      throw new DataError('HOLD_EXPIRED');
    }
    const status = STATUS_BY_OUTCOME[payment.simulatedOutcome ?? 'approved'];
    const paymentDetail = status === 'rejected' ? 'cc_rejected_other_reason' : null;
    const updated: Order = { ...order, status, paymentDetail };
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
    const places = [
      ...order.standing.flatMap((line) =>
        Array.from({ length: line.quantity }, () => ({
          seatId: null,
          sectorName: line.name,
          row: null,
          number: null,
          price: line.price,
        })),
      ),
      ...order.seats,
    ];
    return places.map((seat, index) => {
      const id = `${order.id}-${index + 1}`;
      const sector = layout.sectors.find((candidate) => candidate.name === seat.sectorName);
      return {
        id,
        orderId: order.id,
        eventId: event.id,
        performanceId: order.performanceId,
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
        price: seat.price,
        buyerEmail,
        token: createTicketToken(id, event.id, seat.seatId ?? 'general'),
      };
    });
  }
}
