import { BackofficeOrder, DayValue, OrderState, Settlement } from './backoffice.models';

/** `/api/admin/sales` and `/api/producer/sales`. Amounts are in cents. */
export interface SalesReport {
  /** One row per performance. */
  performances: {
    eventId: string;
    performanceId: string;
    name: string;
    startsAt: string;
    sold: number;
    capacity: number;
    /** What buyers paid. */
    revenue: number;
    /** The revenue without the service fee: what the producer receives. */
    net: number;
    /** The service fee TICKING kept. */
    fee: number;
  }[];
  /** The last seven days, oldest first. */
  days: { date: string; tickets: number }[];
  sectors: { sector: string; sold: number; capacity: number }[];
}

/** An order as the back office endpoints return it. */
export interface SoldOrder {
  id: string;
  eventName: string;
  startsAt: string;
  buyerEmail: string;
  tickets: number;
  places: string;
  total: number;
  status: OrderState;
  paidAt: string;
  serviceFee: number;
  paymentId: string | null;
}

const WEEKDAY = new Intl.DateTimeFormat('es-AR', { weekday: 'short', timeZone: 'UTC' });
const ORDER_DATE = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Argentina/Cordoba',
});

export function toDayValues(days: SalesReport['days']): DayValue[] {
  return days.map(({ date, tickets }) => {
    const label = WEEKDAY.format(new Date(`${date}T12:00:00Z`)).replace('.', '');
    return { label: label.charAt(0).toUpperCase() + label.slice(1), value: tickets };
  });
}

export function toBackofficeOrder({
  status,
  paidAt,
  startsAt,
  ...order
}: SoldOrder): BackofficeOrder {
  return {
    ...order,
    performanceLabel: ORDER_DATE.format(new Date(startsAt)),
    state: status,
    placedOn: ORDER_DATE.format(new Date(paidAt)),
  };
}

export function toSettlements(report: SalesReport): Settlement[] {
  return report.performances
    .filter((item) => item.revenue > 0)
    .map(({ performanceId, name, startsAt, sold, revenue, fee, net }) => ({
      performanceId,
      eventName: name,
      performanceLabel: ORDER_DATE.format(new Date(startsAt)),
      tickets: sold,
      gross: revenue,
      fee,
      net,
    }));
}

export function sum<T>(items: T[], value: (item: T) => number): number {
  return items.reduce((total, item) => total + value(item), 0);
}
