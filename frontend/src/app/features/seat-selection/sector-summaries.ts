import { countBlocks } from '../../core/venue/seat-blocks';
import { LayoutSector, Seat, VenueLayout } from '../../core/venue/venue-layout';

/** Price and availability of one section, sold out or not. */
export interface SectorSummary {
  id: string;
  name: string;
  zoneId: string;
  stand: string | null;
  level: string | null;
  standing: boolean;
  /** Final price in cents; null when the event does not sell the section. */
  price: number | null;
  /** Free seats or places. */
  available: number;
  /** Groups of `quantity` seats together that still fit. */
  blocks: number;
}

export function seatsBySector(layout: VenueLayout): Map<string, Seat[]> {
  const groups = new Map<string, Seat[]>(layout.sectors.map((sector) => [sector.id, []]));
  for (const seat of layout.seats) {
    groups.get(seat.sectorId)?.push(seat);
  }
  return groups;
}

export interface Stock {
  seats: ReadonlyMap<string, Seat[]>;
  sold: ReadonlySet<string>;
  /** Places left per zone id, for the standing sections. */
  standing: ReadonlyMap<string, number>;
  prices: ReadonlyMap<string, number>;
  quantity: number;
}

export function summarize(sector: LayoutSector, stock: Stock): SectorSummary {
  const { id, name, zoneId, standing } = sector;
  const price = stock.prices.get(zoneId) ?? null;
  const seats = stock.seats.get(id) ?? [];
  const available = standing
    ? (stock.standing.get(zoneId) ?? 0)
    : seats.reduce((free, seat) => free + (stock.sold.has(seat.id) ? 0 : 1), 0);
  const blocks = standing
    ? Math.floor(available / stock.quantity)
    : countBlocks(seats, stock.sold, stock.quantity);
  return {
    id,
    name,
    zoneId,
    standing,
    stand: sector.stand ?? null,
    level: sector.level ?? null,
    price,
    available: price === null ? 0 : available,
    blocks: price === null ? 0 : blocks,
  };
}

/** Cheapest final price among the sections of one stand and level that still have places. */
export function fromPrice(
  summaries: readonly SectorSummary[],
  stand: string,
  level: string,
): number | null {
  const prices = summaries
    .filter((entry) => entry.stand === stand && entry.level === level && entry.available > 0)
    .map((entry) => entry.price!);
  return prices.length ? Math.min(...prices) : null;
}
