/** Amounts are always integers in ARS cents and always final (service fee included). */
export type Cents = number;

export type CityName = 'Córdoba' | 'CABA' | 'Rosario' | 'Mendoza';

export type CategoryId = 'recitales' | 'deportes' | 'teatro' | 'cine' | 'festivales';

export type PosterShape = 'disc' | 'stripes' | 'block' | 'arc';

/** Content colors, equivalent to a producer's flyer. They are data, not design tokens. */
export interface PosterPalette {
  bg: string;
  fg: string;
  accent: string;
}

export interface PosterArt {
  palette: PosterPalette;
  shape: PosterShape;
  imageUrl?: string;
  /** A small version of the image, for cards. */
  thumbnailUrl?: string;
}

export type AvailabilityLevel = 'available' | 'low' | 'soldOut';

export interface Availability {
  label: string;
  level: AvailabilityLevel;
}

export interface HeroContent {
  tag: string;
  description: string;
  whenLabel: string;
  bandColor: string;
  titleColor: string;
}

export interface SearchFilters {
  text?: string;
  city?: CityName;
  category?: CategoryId;
  /** First and last day, as YYYY-MM-DD. */
  from?: string;
  to?: string;
  /** In cents. Both are compared against the cheapest price of the event. */
  minPrice?: number;
  maxPrice?: number;
}

/** One page of a listing, counted from 0. */
export interface EventPage {
  items: EventSummary[];
  page: number;
  size: number;
  total: number;
}

/** A past purchase of the user. */
export interface PurchaseSummary {
  id: string;
  eventId: string;
  eventName: string;
  whenLabel: string;
  venue: string;
  total: number;
  /** Part of the total, not added on top. */
  serviceFee: number;
  tickets: Ticket[];
}

/** One date and time of an event. Each one has its own seats. */
export interface Performance {
  id: string;
  startsAt: string;
  cancelled?: boolean;
}

export interface PerformanceAvailability {
  performanceId: string;
  startsAt: string;
  capacity: number;
  available: number;
  zones: ZoneAvailability[];
}

export interface ZoneAvailability {
  zoneId: string;
  capacity: number;
  available: number;
  standing: boolean;
}

export interface EventSummary {
  /** Buying goes through the virtual queue first. */
  highDemand?: boolean;
  id: string;
  name: string;
  shortName: string;
  category: CategoryId;
  city: CityName;
  venue: string;
  venueId: string;
  dateLabel: string;
  /** The first performance. */
  startsAt: string;
  /** Soonest first. */
  performances: Performance[];
  fromPrice: Cents;
  availability: Availability;
  poster: PosterArt;
  hero?: HeroContent;
  /** Written by the organizer of a published event. */
  description?: string;
  /** Final price of each venue zone, when the organizer set them. */
  zonePrices?: PriceZone[];
  /** Practical information, when the organizer gave it. Doors open as "HH:mm". */
  doorsOpen?: string;
  address?: string;
  minimumAge?: number;
  /** The whole event was cancelled. */
  cancelled?: boolean;
  /** Tickets one account may buy for each performance. */
  purchaseLimit?: number;
}

export interface Movie {
  id: string;
  title: string;
  genreLabel: string;
  poster: PosterArt;
  showtimes: string[];
}

export interface Category {
  id: CategoryId;
  name: string;
  countLabel: string;
  poster: PosterArt;
}

export interface PriceZone {
  id: string;
  name: string;
  price: Cents;
}

export interface StandingAvailability {
  zoneId: string;
  name: string;
  capacity: number;
  remaining: number;
}

export interface SeatInventory {
  eventId: string;
  performanceId: string;
  venueId: string;
  priceZones: PriceZone[];
  soldSeatIds: string[];
  standing: StandingAvailability[];
}

/** A numbered seat with everything needed to show it and charge for it. */
export interface HeldSeat {
  seatId: string;
  sectorName: string;
  row: string;
  number: number;
  price: Cents;
}

/** Places of one standing zone. They have no row or seat. */
export interface OrderedStanding {
  name: string;
  quantity: number;
  /** Final price of each place. */
  price: Cents;
}

export interface HeldStanding extends OrderedStanding {
  zoneId: string;
}

/** What a buyer asks to hold: numbered seats, standing places or both. */
export interface HoldSelection {
  seats: string[];
  standing: { zoneId: string; quantity: number }[];
}

export interface Hold {
  id: string;
  eventId: string;
  performanceId: string;
  seats: HeldSeat[];
  standing: HeldStanding[];
  total: Cents;
  idempotencyKey: string;
  /** Epoch milliseconds. */
  expiresAt: number;
  /** A payment is being decided: the seats cannot be changed meanwhile. */
  inPayment?: boolean;
}

export type OrderStatus =
  'pending' | 'payment_pending' | 'paid' | 'rejected' | 'refund_pending' | 'refunded';

export interface Order {
  id: string;
  holdId: string;
  eventId: string;
  performanceId: string;
  /** When the performance starts. */
  startsAt: string;
  seats: HeldSeat[];
  standing: OrderedStanding[];
  /** What the buyer pays. */
  total: Cents;
  /** Part of the total, never added on top of it. */
  serviceFee: Cents;
  /** The total in pesos, as the payment form takes it. */
  amount: number;
  status: OrderStatus;
  /** The payment provider's reason for the current status. */
  paymentDetail: string | null;
  expiresAt: number;
  /** Set while the buyer may ask for the money back after a reschedule. */
  refundableUntil?: string | null;
  /** The seller's key for the card form; null when payments are simulated. */
  paymentPublicKey?: string | null;
}

export type SimulatedOutcome = 'approved' | 'rejected' | 'pending';

/** What the provider's form returns: a one-time token, never the card number. */
export interface CardToken {
  token: string;
  paymentMethodId: string;
  issuerId?: string;
  identificationType?: string;
  identificationNumber?: string;
}

/** Never carries an amount: the backend charges the order's total. */
export interface PaymentRequest {
  buyerEmail: string;
  card?: CardToken;
  simulatedOutcome?: SimulatedOutcome;
}

export interface PaymentConfig {
  provider: 'simulated' | 'mercadopago' | 'none';
}

export interface Ticket {
  id: string;
  orderId: string;
  eventId: string;
  performanceId: string;
  eventName: string;
  startsAt: string;
  whenLabel: string;
  dateLabel: string;
  venue: string;
  /** Null for a standing place. */
  seatId: string | null;
  sectorName: string;
  row: string | null;
  number: number | null;
  gate: string;
  /** What was paid for this ticket, in cents. */
  price?: Cents;
  buyerEmail: string;
  /** Signed token encoded in the QR code. */
  token: string;
  used?: boolean;
  /** Its performance was cancelled. */
  cancelled?: boolean;
  /** Set while it waits for that address to have an account. */
  pendingTransferTo?: string | null;
}

export type TransferOutcome = 'completed' | 'pending';
