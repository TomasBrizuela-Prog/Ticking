import { AvailabilityLevel, PriceZone, ZoneAvailability } from '../../core/data/models';
import { VenueLayout } from '../../core/venue/venue-layout';
import { StadiumSpec, VenueSpec } from '../../core/venue/venue-spec';

/** Under this share of free places a zone or a performance is running out. */
const FEW_PLACES = 0.1;

export interface PriceCell {
  zoneId: string;
  name: string;
  /** Final price in cents. */
  price: number;
  level: AvailabilityLevel;
  /** Free seats or places; null while unknown. */
  available: number | null;
}

export interface MatrixRow {
  name: string;
  /** One per column; null when the stand has no such level. */
  cells: (PriceCell | null)[];
  /** Why the whole row has nothing to sell. */
  note: string | null;
}

export interface PriceBlock {
  /** Null for a plain list. */
  name: string | null;
  cells: PriceCell[];
}

/** The prices of an event, arranged the way the venue is built. */
export interface PriceBoard {
  standing: PriceCell[];
  /** Stands by levels, for stadiums. */
  matrix: { columns: string[]; rows: MatrixRow[] } | null;
  /** Groups of zones, for every other venue with seats. */
  blocks: PriceBlock[];
}

export function availabilityLevel(available: number, capacity: number): AvailabilityLevel {
  if (available === 0) {
    return 'soldOut';
  }
  return available <= capacity * FEW_PLACES ? 'low' : 'available';
}

const THEATRE_GROUPS = ['Platea', 'Pullman', 'Palco'];

export function buildPriceBoard(
  spec: VenueSpec,
  layout: VenueLayout,
  prices: readonly PriceZone[],
  availability: readonly ZoneAvailability[],
): PriceBoard {
  const cellOf = (zoneId: string): PriceCell | null => {
    const zone = prices.find((candidate) => candidate.id === zoneId);
    if (!zone) {
      return null;
    }
    const stock = availability.find((candidate) => candidate.zoneId === zoneId);
    return {
      zoneId,
      name: zone.name,
      price: zone.price,
      level: stock ? availabilityLevel(stock.available, stock.capacity) : 'available',
      available: stock?.available ?? null,
    };
  };
  const cellsOf = (standing: boolean): PriceCell[] =>
    [
      ...new Set(
        layout.sectors
          .filter((sector) => sector.standing === standing)
          .map((sector) => sector.zoneId),
      ),
    ].flatMap((zoneId) => cellOf(zoneId) ?? []);

  const standing = cellsOf(true);
  if (spec.generator === 'stadium') {
    return { standing, matrix: stadiumMatrix(spec, cellOf), blocks: [] };
  }
  return { standing, matrix: null, blocks: blocksOf(spec, cellsOf(false)) };
}

function stadiumMatrix(
  spec: StadiumSpec,
  cellOf: (zoneId: string) => PriceCell | null,
): PriceBoard['matrix'] {
  const rows = spec.stands.map((stand): MatrixRow => {
    const cells = spec.tiers.map((tier) => {
      const sector = spec.sectors.find(
        (candidate) => candidate.stand === stand.id && candidate.tier === tier.id,
      );
      return sector ? cellOf(sector.zoneId) : null;
    });
    const empty = cells.every((cell) => cell === null);
    return { name: stand.name, cells, note: empty ? 'No se vende en este show' : null };
  });
  return { columns: spec.tiers.map((tier) => tier.name), rows };
}

function blocksOf(spec: VenueSpec, cells: PriceCell[]): PriceBlock[] {
  if (cells.length === 0) {
    return [];
  }
  if (spec.generator === 'cinema') {
    return [{ name: 'Sala', cells }];
  }
  if (spec.generator !== 'theatre') {
    return [{ name: null, cells }];
  }
  const groupOf = (cell: PriceCell) =>
    THEATRE_GROUPS.find((group) => cell.name.startsWith(group)) ?? null;
  const names = [...THEATRE_GROUPS, null];
  return names
    .map((group) => ({
      name: group === 'Palco' ? 'Palcos' : group,
      cells: cells
        .filter((cell) => groupOf(cell) === group)
        .sort((a, b) => b.price - a.price || a.name.localeCompare(b.name)),
    }))
    .filter((block) => block.cells.length > 0);
}
