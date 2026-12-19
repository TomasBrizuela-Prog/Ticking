import { StadiumSpec, ZoneSpec } from './venue-spec';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Seat {
  id: string;
  sectorId: string;
  sectorName: string;
  zoneId: string;
  row: string;
  number: number;
  /** Seats between two aisles share a block; only they can be "together". */
  block: number;
  /** Which tier or row mesh the seat sits on, used to animate them together. */
  tierOrder: number;
  position: Vec3;
  wheelchair: boolean;
  /** Higher is a better view. Only comparable within the same venue. */
  quality: number;
}

export interface ArcTier {
  kind: 'arc';
  order: number;
  radiusX: number;
  radiusZ: number;
  width: number;
  depth: number;
  height: number;
  /** Degrees. */
  from: number;
  to: number;
}

export interface SlabTier {
  kind: 'slab';
  order: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  curve: number;
}

export type TierGeometry = ArcTier | SlabTier;

export interface LayoutSector {
  id: string;
  name: string;
  zoneId: string;
  gate: string;
  standing: boolean;
  /** Only for standing sectors. */
  capacity: number;
  /** Only in stadiums: the stand and level the sector belongs to. */
  stand?: string;
  level?: string;
}

export interface VenueLayout {
  id: string;
  name: string;
  zones: ZoneSpec[];
  sectors: LayoutSector[];
  seats: Seat[];
  tiers: TierGeometry[];
  stage: {
    kind: 'stage' | 'screen';
    label: string;
    position: Vec3;
    width: number;
    height: number;
    depth: number;
  };
  field: { label: string; radiusX: number; radiusZ: number } | null;
  /** Point the audience looks at. */
  focus: Vec3;
  /** Radius of the circle on the floor that contains the whole venue. */
  radius: number;
  seatRadius: number;
  /** Only for venues with a 3D model of their own: the spec the scene is dressed from. */
  stadium?: StadiumSpec;
}

/** Numbered seats plus standing places. */
export function capacityOf(layout: VenueLayout): number {
  return layout.sectors
    .filter((sector) => sector.standing)
    .reduce((total, sector) => total + sector.capacity, layout.seats.length);
}
