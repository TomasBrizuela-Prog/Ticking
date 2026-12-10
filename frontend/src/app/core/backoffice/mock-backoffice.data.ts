import { BackofficeOrder, DayValue, ProducerEvent, QueueSetting } from './backoffice.models';

// Invented figures, only to give the back office something to show.

/** Colors of the poster generated for a show without a flyer. Content, like every poster. */
export const GENERATED_POSTER_PALETTE = { bg: '#1B1F5E', fg: '#F7F8FA', accent: '#7FDCEB' };

export const SALES_PER_DAY: DayValue[] = [
  { label: 'Lun', value: 142 },
  { label: 'Mar', value: 188 },
  { label: 'Mié', value: 165 },
  { label: 'Jue', value: 240 },
  { label: 'Vie', value: 415 },
  { label: 'Sáb', value: 502 },
  { label: 'Dom', value: 318 },
];

export const PRODUCER_EVENTS: ProducerEvent[] = [
  {
    id: 'bad-bunny',
    name: 'Bad Bunny: World Tour',
    venueName: 'Estadio Más Monumental',
    dateLabel: 'Sáb 13 mar',
    status: 'published',
    sold: 38_420,
    capacity: 52_000,
  },
  {
    id: 'dua-lipa',
    name: 'Dua Lipa: Radical Optimism',
    venueName: 'Quality Arena',
    dateLabel: 'Sáb 6 mar',
    status: 'published',
    sold: 6_180,
    capacity: 9_000,
  },
  {
    id: 'la-konga',
    name: 'La Konga',
    venueName: 'Metropolitano',
    dateLabel: 'Sáb 27 feb',
    status: 'draft',
    sold: 0,
    capacity: 4_500,
  },
];

function order(
  id: string,
  eventName: string,
  buyerEmail: string,
  tickets: number,
  total: number,
  placedOn: string,
): BackofficeOrder {
  return { id, eventName, buyerEmail, tickets, total, placedOn, state: 'paid' };
}

/** The first four belong to the producer's events; the rest are only visible to admins. */
export const ORDERS: BackofficeOrder[] = [
  order('TK-10482', 'Bad Bunny: World Tour', 'marina.g@ejemplo.com', 2, 22_400_000, '9 dic'),
  order('TK-10477', 'Bad Bunny: World Tour', 'julian.p@ejemplo.com', 4, 41_600_000, '9 dic'),
  order('TK-10461', 'Dua Lipa: Radical Optimism', 'sofia.r@ejemplo.com', 1, 5_430_000, '8 dic'),
  order('TK-10440', 'Dua Lipa: Radical Optimism', 'tomas.v@ejemplo.com', 3, 16_290_000, '7 dic'),
  order('TK-10433', 'Cosquín Rock', 'lucia.m@ejemplo.com', 2, 13_000_000, '7 dic'),
  order('TK-10418', 'El fantasma de la ópera', 'pablo.d@ejemplo.com', 2, 9_600_000, '6 dic'),
];

export const PRODUCER_ORDER_COUNT = 4;

export const QUEUE_SETTINGS: QueueSetting[] = [
  {
    performanceId: 'the-weeknd-0305',
    eventName: 'The Weeknd: After Hours Til Dawn',
    when: 'Vie 5 mar, 22 h',
    enabled: true,
    admittedPerMinute: 400,
  },
  {
    performanceId: 'argentina-brasil-0325',
    eventName: 'Argentina vs. Brasil',
    when: 'Jue 25 mar, 21 h',
    enabled: true,
    admittedPerMinute: 600,
  },
  {
    performanceId: 'bad-bunny-0313',
    eventName: 'Bad Bunny: World Tour',
    when: 'Sáb 13 mar, 21 h',
    enabled: false,
    admittedPerMinute: 300,
  },
];
