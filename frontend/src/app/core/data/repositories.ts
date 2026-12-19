import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import { VenueSpec } from '../venue/venue-spec';
import {
  Category,
  CityName,
  EventPage,
  EventSummary,
  Hold,
  HoldSelection,
  Movie,
  Order,
  PaymentConfig,
  PaymentRequest,
  PerformanceAvailability,
  PurchaseSummary,
  SearchFilters,
  SeatInventory,
  Ticket,
  TransferOutcome,
} from './models';

/**
 * Data access contracts. Components depend on these tokens only, so the mock implementations
 * can be swapped for HTTP ones in app.config.ts without touching any feature.
 */
export interface EventsRepository {
  /** Events published by organizers, newest first. */
  getPublished(): Observable<EventSummary[]>;
  getFeatured(): Observable<EventSummary[]>;
  getMostSearched(): Observable<EventSummary[]>;
  getThisWeek(city: CityName): Observable<EventSummary[]>;
  getCategories(): Observable<Category[]>;
  getMovies(): Observable<Movie[]>;
  getById(id: string): Observable<EventSummary>;
  /** A page of the upcoming events and movies that match every filter, soonest first. */
  search(filters: SearchFilters, page?: number): Observable<EventPage>;
}

export interface VenuesRepository {
  getSpec(venueId: string): Observable<VenueSpec>;
}

export interface InventoryRepository {
  /** Places left in each performance of the event. */
  getAvailability(eventId: string): Observable<PerformanceAvailability[]>;
  getInventory(eventId: string, performanceId: string): Observable<SeatInventory>;
  /** Idempotent: the same key returns the same hold. Replaces the user's previous hold. */
  createHold(
    eventId: string,
    performanceId: string,
    selection: HoldSelection,
    idempotencyKey: string,
  ): Observable<Hold>;
  releaseHold(holdId: string): Observable<void>;
  /** The user's hold for the performance, if it has not expired. */
  getActiveHold(performanceId: string): Observable<Hold | null>;
}

export interface OrdersRepository {
  /** Idempotent per hold. */
  createOrder(holdId: string): Observable<Order>;
  getOrder(orderId: string): Observable<Order>;
  /** Paying an order that already has a payment returns how it is going. */
  pay(orderId: string, payment: PaymentRequest): Observable<Order>;
  /** Asks the payment provider about a payment in process. */
  verifyPayment(orderId: string): Observable<Order>;
  getPaymentConfig(): Observable<PaymentConfig>;
  getMyTickets(): Observable<Ticket[]>;
  /** E-mails the tickets of a paid order again to the buyer. */
  resendTickets(orderId: string): Observable<void>;
  /** Money back for a rescheduled performance, while the window is open. */
  requestRefund(orderId: string): Observable<Order>;
  /** Passes a ticket to another account; 'pending' until that address has one. */
  transferTicket(ticketId: string, email: string): Observable<TransferOutcome>;
  cancelTransfer(ticketId: string): Observable<void>;
  /** Paid orders, newest event first. */
  getMyPurchases(): Observable<PurchaseSummary[]>;
}

export const EVENTS_REPOSITORY = new InjectionToken<EventsRepository>('EventsRepository');
export const VENUES_REPOSITORY = new InjectionToken<VenuesRepository>('VenuesRepository');
export const INVENTORY_REPOSITORY = new InjectionToken<InventoryRepository>('InventoryRepository');
export const ORDERS_REPOSITORY = new InjectionToken<OrdersRepository>('OrdersRepository');

export type DataErrorCode =
  | 'NOT_FOUND'
  | 'SEAT_UNAVAILABLE'
  | 'HOLD_EXPIRED'
  | 'PURCHASE_LIMIT'
  /** The performance has a queue and the buyer has no valid turn. */
  | 'QUEUE_REQUIRED'
  | 'QUEUE_UNAVAILABLE';

export class DataError extends Error {
  constructor(readonly code: DataErrorCode) {
    super(code);
    this.name = 'DataError';
  }
}
