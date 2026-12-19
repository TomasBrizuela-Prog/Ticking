import { CategoryId, Cents } from '../data/models';
import { VenueSpec } from '../venue/venue-spec';

export interface DayValue {
  label: string;
  value: number;
}

export interface SalesDashboard {
  ticketsSold: number;
  revenue: Cents;
  activeEvents: number;
  occupancy: { sector: string; sold: number; capacity: number }[];
  salesPerDay: DayValue[];
}

export type EventStatus = 'draft' | 'published';

export interface PerformanceSales {
  id: string;
  dateLabel: string;
  sold: number;
  capacity: number;
}

export interface ProducerEvent {
  id: string;
  name: string;
  venueName: string;
  dateLabel: string;
  status: EventStatus;
  /** All performances together. */
  sold: number;
  capacity: number;
  performances: PerformanceSales[];
}

export interface Performance {
  /** YYYY-MM-DD */
  date: string;
  /** HH:mm */
  time: string;
}

export interface ZonePrice {
  zoneId: string;
  zoneName: string;
  /** What the producer receives, before the service fee. */
  basePrice: Cents;
}

export interface EventDraft {
  id: string;
  /** Only needed to create an event when the user is not in exactly one organization. */
  organizationId?: string;
  name: string;
  category: CategoryId;
  description: string;
  /** Where the uploaded flyer is served from; null draws a generated poster. */
  flyerUrl: string | null;
  /** "HH:mm". */
  doorsOpen?: string | null;
  address?: string | null;
  minimumAge?: number | null;
  performances: Performance[];
  venueId: string;
  prices: ZonePrice[];
  status: EventStatus;
}

export interface VenueOption {
  id: string;
  name: string;
  zones: { id: string; name: string }[];
}

export type OrderState = 'paid' | 'refund_pending' | 'refunded';

export const ORDER_STATE_LABELS: Record<OrderState, string> = {
  paid: 'Pagada',
  refund_pending: 'Reembolso en curso',
  refunded: 'Reembolsada',
};

export interface BackofficeOrder {
  id: string;
  eventName: string;
  /** Which performance was bought. */
  performanceLabel: string;
  buyerEmail: string;
  tickets: number;
  /** "Campo de pie, entrada general × 2; Sívori baja, fila 1, asiento 1" */
  places: string;
  total: Cents;
  state: OrderState;
  placedOn: string;
}

export interface AdminDashboard {
  revenue: Cents;
  ticketsSold: number;
  salesPerDay: DayValue[];
  topEvents: { name: string; sold: number; capacity: number }[];
}

export interface VenueSummary {
  id: string;
  name: string;
  kind: VenueSpec['generator'];
  /** Numbered seats plus standing places. */
  capacity: number;
}

export interface QueueSetting {
  performanceId: string;
  eventName: string;
  when: string;
  enabled: boolean;
  admittedPerMinute: number;
}

export type ScanOutcome = 'valid' | 'used' | 'invalid' | 'wrongEvent';

export interface ScanResult {
  outcome: ScanOutcome;
  /** Who and where, when the ticket was recognized. */
  detail: string | null;
}

export interface DoorEvent {
  id: string;
  name: string;
  venue: string;
  /** Soonest first. */
  performances: { id: string; startsAt: string }[];
}
