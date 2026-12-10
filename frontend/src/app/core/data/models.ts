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
  /** In cents. Compared against the cheapest price of the event. */
  maxPrice?: number;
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
  startsAt: string;
  fromPrice: Cents;
  availability: Availability;
  poster: PosterArt;
  hero?: HeroContent;
  /** Written by the organizer of a published event. */
  description?: string;
  /** Final price of each venue zone, when the organizer set them. */
  zonePrices?: PriceZone[];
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
  capacity: number;
  remaining: number;
}

export interface SeatInventory {
  eventId: string;
  venueId: string;
  priceZones: PriceZone[];
  soldSeatIds: string[];
  standing: StandingAvailability[];
}

/** A seat (or standing place) with everything needed to show it and charge for it. */
export interface HeldSeat {
  seatId: string;
  sectorName: string;
  row: string | null;
  number: number | null;
  price: Cents;
}

export interface Hold {
  id: string;
  eventId: string;
  seats: HeldSeat[];
  total: Cents;
  idempotencyKey: string;
  /** Epoch milliseconds. */
  expiresAt: number;
}

export type OrderStatus = 'pending' | 'paid' | 'rejected';

export interface Order {
  id: string;
  holdId: string;
  eventId: string;
  seats: HeldSeat[];
  /** What the buyer pays. */
  total: Cents;
  /** Part of the total, never added on top of it. */
  serviceFee: Cents;
  status: OrderStatus;
  expiresAt: number;
}

export interface PaymentRequest {
  buyerEmail: string;
  simulateRejection?: boolean;
}

export interface Ticket {
  id: string;
  orderId: string;
  eventId: string;
  eventName: string;
  startsAt: string;
  whenLabel: string;
  dateLabel: string;
  venue: string;
  seatId: string;
  sectorName: string;
  row: string | null;
  number: number | null;
  gate: string;
  /** What was paid for this ticket, in cents. */
  price?: Cents;
  buyerEmail: string;
  /** Signed token encoded in the QR code. */
  token: string;
}
