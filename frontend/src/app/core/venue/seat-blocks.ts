import { Seat } from './venue-layout';

/**
 * Groups free seats into runs that can be sold together: same sector, row and block, with
 * consecutive numbers. Each run is sorted by seat number.
 */
export function contiguousRuns(seats: Seat[], unavailable: ReadonlySet<string>): Seat[][] {
  const free = seats
    .filter((seat) => !unavailable.has(seat.id))
    .sort(
      (a, b) =>
        a.sectorId.localeCompare(b.sectorId) ||
        a.row.localeCompare(b.row) ||
        a.block - b.block ||
        a.number - b.number,
    );
  const runs: Seat[][] = [];
  for (const seat of free) {
    const run = runs[runs.length - 1];
    const previous = run?.[run.length - 1];
    const follows =
      previous &&
      previous.sectorId === seat.sectorId &&
      previous.row === seat.row &&
      previous.block === seat.block &&
      previous.number + 1 === seat.number;
    if (follows) {
      run.push(seat);
    } else {
      runs.push([seat]);
    }
  }
  return runs;
}

/** How many separate groups of `quantity` seats together fit in the free seats. */
export function countBlocks(
  seats: Seat[],
  unavailable: ReadonlySet<string>,
  quantity: number,
): number {
  return contiguousRuns(seats, unavailable).reduce(
    (total, run) => total + Math.floor(run.length / quantity),
    0,
  );
}

function averageQuality(seats: Seat[]): number {
  return seats.reduce((sum, seat) => sum + seat.quality, 0) / seats.length;
}

/** Every window of `quantity` neighbouring seats. */
function windows(runs: Seat[][], quantity: number): Seat[][] {
  return runs.flatMap((run) =>
    Array.from({ length: Math.max(0, run.length - quantity + 1) }, (_, start) =>
      run.slice(start, start + quantity),
    ),
  );
}

export interface BestSeatsQuery {
  seats: Seat[];
  unavailable: ReadonlySet<string>;
  quantity: number;
  /** Final price per zone id. */
  prices: ReadonlyMap<string, number>;
  /** Restricts the search to one sector. */
  sectorId?: string | null;
}

/**
 * Picks the best `quantity` seats together, or null when no block is big enough.
 *
 * Ordering, documented because buyers rely on it:
 * 1. Price zones are ranked from cheapest to best by their final price. The search takes the
 *    best ranked zone that still has `quantity` seats together.
 * 2. Inside that zone it takes the block with the highest average view quality (in a stadium,
 *    closest to the stage; in a room, closest to the centre of the best row).
 */
export function findBestSeats(query: BestSeatsQuery): Seat[] | null {
  const { seats, unavailable, quantity, prices, sectorId } = query;
  const candidates = sectorId ? seats.filter((seat) => seat.sectorId === sectorId) : seats;
  const price = (block: Seat[]) => prices.get(block[0].zoneId) ?? 0;
  const ranked = windows(contiguousRuns(candidates, unavailable), quantity).sort(
    (a, b) => price(b) - price(a) || averageQuality(b) - averageQuality(a),
  );
  return ranked[0] ?? null;
}
