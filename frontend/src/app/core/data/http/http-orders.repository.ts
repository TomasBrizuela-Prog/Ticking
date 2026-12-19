import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, forkJoin, map, Observable } from 'rxjs';
import { formatWhen } from '../format-when';
import {
  Order,
  PaymentConfig,
  PaymentRequest,
  PurchaseSummary,
  Ticket,
  TransferOutcome,
} from '../models';
import { OrdersRepository } from '../repositories';
import { toDataError } from './data-error';
import { shortDate } from './published-event';

/** An order as the backend returns it: the order plus the event it was for. */
export interface StoredOrder extends Order {
  eventName: string;
  venue: string;
  startsAt: string;
}

export type StoredTicket = Omit<Ticket, 'whenLabel' | 'dateLabel'>;

function toTicket(ticket: StoredTicket): Ticket {
  return {
    ...ticket,
    whenLabel: formatWhen(ticket.startsAt),
    dateLabel: shortDate(ticket.startsAt),
  };
}

@Injectable()
export class HttpOrdersRepository implements OrdersRepository {
  private readonly http = inject(HttpClient);

  createOrder(holdId: string): Observable<Order> {
    return this.http.post<Order>('/api/orders', { holdId }).pipe(catchError(toDataError));
  }

  getOrder(orderId: string): Observable<Order> {
    return this.http
      .get<Order>(`/api/orders/${encodeURIComponent(orderId)}`)
      .pipe(catchError(toDataError));
  }

  pay(orderId: string, payment: PaymentRequest): Observable<Order> {
    return this.http
      .post<Order>(`/api/orders/${encodeURIComponent(orderId)}/payment`, payment)
      .pipe(catchError(toDataError));
  }

  verifyPayment(orderId: string): Observable<Order> {
    return this.http
      .post<Order>(`/api/orders/${encodeURIComponent(orderId)}/verification`, {})
      .pipe(catchError(toDataError));
  }

  getPaymentConfig(): Observable<PaymentConfig> {
    return this.http.get<PaymentConfig>('/api/payments/config').pipe(catchError(toDataError));
  }

  resendTickets(orderId: string): Observable<void> {
    return this.http
      .post<void>(`/api/orders/${encodeURIComponent(orderId)}/resend`, {
        idempotencyKey: crypto.randomUUID(),
      })
      .pipe(catchError(toDataError));
  }

  requestRefund(orderId: string): Observable<Order> {
    return this.http
      .post<Order>(`/api/orders/${encodeURIComponent(orderId)}/refund-request`, {})
      .pipe(catchError(toDataError));
  }

  transferTicket(ticketId: string, email: string): Observable<TransferOutcome> {
    return this.http
      .post<{ status: TransferOutcome }>(this.transferUrl(ticketId), { email })
      .pipe(map((response) => response.status));
  }

  cancelTransfer(ticketId: string): Observable<void> {
    return this.http.delete<void>(this.transferUrl(ticketId));
  }

  private transferUrl(ticketId: string): string {
    return `/api/tickets/${encodeURIComponent(ticketId)}/transfer`;
  }

  getMyTickets(): Observable<Ticket[]> {
    return this.http.get<StoredTicket[]>('/api/tickets/mine').pipe(
      map((tickets) => tickets.map(toTicket)),
      catchError(toDataError),
    );
  }

  getMyPurchases(): Observable<PurchaseSummary[]> {
    return forkJoin([
      this.http.get<StoredOrder[]>('/api/orders/mine').pipe(catchError(toDataError)),
      this.getMyTickets(),
    ]).pipe(
      map(([orders, tickets]) =>
        orders.map((order) => ({
          id: order.id,
          eventId: order.eventId,
          eventName: order.eventName,
          whenLabel: formatWhen(order.startsAt),
          venue: order.venue,
          total: order.total,
          serviceFee: order.serviceFee,
          tickets: tickets.filter((ticket) => ticket.orderId === order.id),
        })),
      ),
    );
  }
}
