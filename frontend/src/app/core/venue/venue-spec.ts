/** JSON description of a venue. Lengths are in plan units (the bowl is about 1000 wide). */

export interface ZoneSpec {
  id: string;
  name: string;
  /** Relative price in ARS cents. Each event scales it so the cheapest zone is its "from" price. */
  referencePrice: number;
}

interface VenueSpecBase {
  id: string;
  name: string;
  city?: string;
  zones: ZoneSpec[];
}

export interface BowlSectorSpec {
  id: string;
  name: string;
  zoneId: string;
  gate: string;
  /** Indexes into `tiers`, inner to outer. Each tier is one row of the sector. */
  tiers: number[];
  /** Angle ranges in degrees, in seat numbering order. 0 is opposite the stage end. */
  arcs: [number, number][];
  firstRow: number;
}

/** Stadium or arena: elliptical tiers around a field, with the stage at one end. */
export interface BowlSpec extends VenueSpecBase {
  generator: 'bowl';
  stage: {
    label: string;
    x: number;
    z: number;
    width: number;
    depth: number;
    height: number;
    /** Angle range left without seats because the stage is there. */
    gap: [number, number];
  };
  /** Standing area: sold by capacity, not seat by seat. */
  field: {
    sectorId: string;
    name: string;
    label: string;
    zoneId: string;
    gate: string;
    radiusX: number;
    radiusZ: number;
    capacity: number;
  };
  aisles: { everyDegrees: number; widthDegrees: number };
  /** Width of a tier band at the ends of the ellipse (x axis). */
  tierWidth: number;
  /** Width of a tier band at its sides (z axis). */
  tierDepth: number;
  tiers: { radiusX: number; radiusZ: number; height: number; seatSlots: number }[];
  sectors: BowlSectorSpec[];
}

export interface RowSectorSpec {
  id: string;
  name: string;
  zoneId: string;
  gate: string;
  rows: string[];
}

/** Changes a room applies on top of its base template. Seats are written as "row-number". */
export interface RoomPatch {
  removed?: string[];
  wheelchair?: string[];
}

/** Cinema or theatre: straight or curved rows facing a screen or stage. */
export interface RowsSpec extends VenueSpecBase {
  generator: 'cinema' | 'theatre';
  front: { label: string; width: number; height: number; depth: number; distance: number };
  /** Row labels from the front to the back. */
  rows: string[];
  seatsPerRow: number;
  /** Seat numbers followed by an aisle. */
  aisleAfter: number[];
  seatSpacing: number;
  rowSpacing: number;
  rowRise: number;
  /** How far the ends of each row bend towards the front. */
  curve: number;
  /** Position of the best row, from 0 (front) to 1 (back). */
  bestRowDepth: number;
  sectors: RowSectorSpec[];
  patch?: RoomPatch;
}

/** A venue without seats, such as a festival ground: every area is sold by capacity. */
export interface StandingSpec extends VenueSpecBase {
  generator: 'standing';
  revision: number;
  stage: { label: string };
  /** From the closest to the stage to the farthest. */
  areas: { sectorId: string; name: string; zoneId: string; gate: string; capacity: number }[];
}

export type VenueSpec = BowlSpec | RowsSpec | StadiumSpec | StandingSpec;

/** A room file: a base template plus the differences of this particular room. */
export interface RoomSpec {
  id: string;
  name: string;
  template: string;
  patch: RoomPatch;
}

/** One level of a stadium. Its rows step up and away from the pitch. */
export interface StadiumTierSpec {
  id: string;
  name: string;
  /** Distance in metres from the footprint to the first row. */
  offset: number;
  rowDepth: number;
  /** Height of the first row. */
  height: number;
  /** How much each row rises over the one in front. */
  rise: number;
}

export interface StadiumStandSpec {
  id: string;
  name: string;
  gate: string;
  /** Degrees. 0 points to the end opposite the stage. */
  from: number;
  to: number;
}

export interface StadiumSectorSpec {
  id: string;
  name: string;
  zoneId: string;
  gate: string;
  stand: string;
  tier: string;
  from: number;
  to: number;
  /** Number of the first row, counted from the front of its tier. */
  firstRow: number;
  /** Seats of each row, front to back. */
  rowSeats: number[];
}

/**
 * A real stadium, in metres, with a 3D model of its own. The seats of every section are
 * listed row by row; positions follow from the footprint and the tier.
 */
export interface StadiumSpec extends VenueSpecBase {
  generator: 'stadium';
  /** Folder under `public/venues/` that holds the 3D model. */
  model: string;
  revision: number;
  pitch: { length: number; width: number };
  /** Inner edge of the stands: a superellipse. */
  footprint: { radiusX: number; radiusZ: number; exponent: number };
  seatPitch: number;
  tiers: StadiumTierSpec[];
  stands: StadiumStandSpec[];
  sectors: StadiumSectorSpec[];
  field: {
    sectorId: string;
    name: string;
    label: string;
    zoneId: string;
    gate: string;
    radiusX: number;
    radiusZ: number;
    capacity: number;
  };
  stage: {
    configuration: 'end';
    label: string;
    x: number;
    z: number;
    width: number;
    depth: number;
    height: number;
    runwayLength: number;
    screen: { width: number; height: number };
  };
  roof: { kind: 'stage'; height: number };
  lightTowers: { x: number; z: number; height: number }[];
}
