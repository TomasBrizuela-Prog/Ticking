import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import { EventSummary } from '../data/models';
import { VenueSpec } from '../venue/venue-spec';
import {
  AdminDashboard,
  AuditFilters,
  AuditPage,
  CancellationImpact,
  EventLocks,
  Performance,
  SellerAccount,
  Settlement,
  BackofficeOrder,
  DoorEvent,
  EventDraft,
  ProducerEvent,
  QueueSetting,
  SalesDashboard,
  ScanResult,
  VenueOption,
  VenueSummary,
} from './backoffice.models';

/** What a producer can do. Every result is limited to their organization. */
export interface ProducerRepository {
  getDashboard(): Observable<SalesDashboard>;
  getEvents(): Observable<ProducerEvent[]>;
  getDraft(eventId: string): Observable<EventDraft>;
  /** Idempotent: saving the same draft id again updates it. */
  saveEvent(draft: EventDraft): Observable<EventDraft>;
  getVenueOptions(): Observable<VenueOption[]>;
  /** Stores the image and returns where it is served from. */
  uploadFlyer(file: File): Observable<{ url: string }>;
  getOrders(): Observable<BackofficeOrder[]>;
  /** E-mails the tickets of an order again to its buyer. */
  resendTickets(orderId: string): Observable<void>;
  /** Gross, fee and net of each performance with sales. */
  getSettlements(): Observable<Settlement[]>;
  getLocks(eventId: string): Observable<EventLocks>;
  /** Without a performance, the whole event. */
  getImpact(eventId: string, performanceId?: string): Observable<CancellationImpact>;
  cancel(eventId: string, performanceId?: string): Observable<void>;
  reschedule(eventId: string, performanceId: string, when: Performance): Observable<void>;
  getSellerAccounts(): Observable<SellerAccount[]>;
  /** Where to send the browser to authorize the account. */
  connectSeller(organizationId: string): Observable<string>;
  completeConnection(code: string, state: string): Observable<SellerAccount>;
  disconnectSeller(organizationId: string): Observable<void>;
}

export interface AdminRepository {
  getDashboard(): Observable<AdminDashboard>;
  getVenues(): Observable<VenueSummary[]>;
  getVenue(venueId: string): Observable<VenueSpec>;
  saveVenue(spec: VenueSpec): Observable<VenueSpec>;
  getOrders(): Observable<BackofficeOrder[]>;
  /** Idempotent: refunding a refunded order changes nothing. */
  refund(orderId: string): Observable<BackofficeOrder>;
  getQueueSettings(): Observable<QueueSetting[]>;
  saveQueueSetting(setting: QueueSetting): Observable<QueueSetting>;
  /** The events picked for the home carousel, in order. */
  getFeatured(): Observable<EventSummary[]>;
  saveFeatured(eventIds: string[]): Observable<EventSummary[]>;
  getSettlements(): Observable<Settlement[]>;
  getAudit(filters: AuditFilters, page: number): Observable<AuditPage>;
}

/** What door staff can do, limited to the events they are assigned to. */
export interface DoorRepository {
  getAssignedEvents(): Observable<DoorEvent[]>;
  /** Marks the ticket as used when it is valid for the event. */
  validate(code: string, eventId: string, performanceId?: string): Observable<ScanResult>;
}

export const PRODUCER_REPOSITORY = new InjectionToken<ProducerRepository>('ProducerRepository');
export const ADMIN_REPOSITORY = new InjectionToken<AdminRepository>('AdminRepository');
export const DOOR_REPOSITORY = new InjectionToken<DoorRepository>('DoorRepository');
