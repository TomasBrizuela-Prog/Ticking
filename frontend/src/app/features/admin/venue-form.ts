import { BowlSpec, RowsSpec, VenueSpec } from '../../core/venue/venue-spec';

export type VenueKind = VenueSpec['generator'];

/** The few numbers the editor exposes. The generator derives everything else. */
export interface VenueForm {
  name: string;
  kind: VenueKind;
  /** Rows of a room, or tiers of a stadium. */
  rows: number;
  /** Seats per row, or seats around the innermost tier. */
  seats: number;
  /** How much each row or tier rises over the previous one. */
  rise: number;
  /** How far the ends of each row bend forward (rooms only). */
  curve: number;
}

export const VENUE_LIMITS = {
  rows: { room: [2, 20], bowl: [2, 8] },
  seats: { room: [4, 30], bowl: [30, 120] },
  rise: [0, 24],
  curve: [0, 100],
} as const;

const LETTERS = 'ABCDEFGHIJKLMNOPQRST';
const REFERENCE_PRICE = 5_000_000;

function clamp(value: number, [min, max]: readonly [number, number]): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : min;
}

export function defaultForm(): VenueForm {
  return { name: 'Sala nueva', kind: 'theatre', rows: 10, seats: 16, rise: 9, curve: 40 };
}

export function formFromSpec(spec: VenueSpec): VenueForm {
  if (spec.generator === 'bowl') {
    const [first, second] = spec.tiers;
    return {
      name: spec.name,
      kind: 'bowl',
      rows: spec.tiers.length,
      seats: first.seatSlots,
      rise: second ? second.height - first.height : first.height,
      curve: 0,
    };
  }
  return {
    name: spec.name,
    kind: spec.generator,
    rows: spec.rows.length,
    seats: spec.seatsPerRow,
    rise: spec.rowRise,
    curve: spec.curve,
  };
}

/** Builds a complete spec from the form, keeping every number inside its limits. */
export function buildVenueSpec(id: string, form: VenueForm): VenueSpec {
  return form.kind === 'bowl' ? buildBowl(id, form) : buildRoom(id, form);
}

function zone(id: string, name: string, factor: number) {
  return { id, name, referencePrice: REFERENCE_PRICE * factor };
}

function buildRoom(id: string, form: VenueForm): RowsSpec {
  const isCinema = form.kind === 'cinema';
  const rowCount = clamp(form.rows, VENUE_LIMITS.rows.room);
  const seatsPerRow = clamp(form.seats, VENUE_LIMITS.seats.room);
  const rows = [...LETTERS.slice(0, rowCount)];
  const front = Math.ceil(rowCount / 2);
  const side = Math.max(1, Math.round(seatsPerRow / 4));
  const seatSpacing = 32;
  const width = seatsPerRow * seatSpacing;
  return {
    id,
    name: form.name,
    generator: isCinema ? 'cinema' : 'theatre',
    zones: [zone('platea', 'Platea', 2), zone('fondo', 'Fondo', 1)],
    front: {
      label: isCinema ? 'Pantalla' : 'Escenario',
      width: width * 0.9,
      height: isCinema ? 150 : 60,
      depth: isCinema ? 14 : 70,
      distance: 120,
    },
    rows,
    seatsPerRow,
    aisleAfter: seatsPerRow > 6 ? [side, seatsPerRow - side] : [],
    seatSpacing,
    rowSpacing: 42,
    rowRise: clamp(form.rise, VENUE_LIMITS.rise),
    curve: isCinema ? 0 : clamp(form.curve, VENUE_LIMITS.curve),
    bestRowDepth: isCinema ? 0.65 : 0.25,
    sectors: [
      { id: 'platea', name: 'Platea', zoneId: 'platea', gate: '1', rows: rows.slice(0, front) },
      { id: 'fondo', name: 'Fondo', zoneId: 'fondo', gate: '2', rows: rows.slice(front) },
    ],
  };
}

function buildBowl(id: string, form: VenueForm): BowlSpec {
  const tierCount = clamp(form.rows, VENUE_LIMITS.rows.bowl);
  const slots = clamp(form.seats, VENUE_LIMITS.seats.bowl);
  const rise = Math.max(2, clamp(form.rise, VENUE_LIMITS.rise));
  const tiers = Array.from({ length: tierCount }, (_, index) => ({
    radiusX: 276 + 26 * index,
    radiusZ: 160 + 22 * index,
    height: rise * (index + 1),
    seatSlots: slots + 6 * index,
  }));
  const lower = Math.ceil(tierCount / 2);
  const indexes = tiers.map((_, index) => index);
  const arcs: [number, number][] = [
    [210, 360],
    [0, 150],
  ];
  return {
    id,
    name: form.name,
    generator: 'bowl',
    zones: [
      zone('campo', 'Campo', 1),
      zone('baja', 'Platea baja', 2),
      zone('alta', 'Platea alta', 1.4),
    ],
    stage: {
      label: 'Escenario',
      x: -196,
      z: 0,
      width: 84,
      depth: 120,
      height: 32,
      gap: [150, 210],
    },
    field: {
      sectorId: 'campo',
      name: 'Campo de pie',
      label: 'Campo',
      zoneId: 'campo',
      gate: 'A',
      radiusX: 250,
      radiusZ: 134,
      capacity: 4000,
    },
    aisles: { everyDegrees: 45, widthDegrees: 3.5 },
    tierWidth: 26,
    tierDepth: 22,
    tiers,
    sectors: [
      {
        id: 'baja',
        name: 'Platea baja',
        zoneId: 'baja',
        gate: 'F',
        tiers: indexes.slice(0, lower),
        arcs,
        firstRow: 1,
      },
      {
        id: 'alta',
        name: 'Platea alta',
        zoneId: 'alta',
        gate: 'K',
        tiers: indexes.slice(lower),
        arcs,
        firstRow: lower + 1,
      },
    ],
  };
}
