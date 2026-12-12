import { ringPoint, rowPlace, seatPosition, tierOf } from '../../../../core/venue/stadium-geometry';
import { Vec3 } from '../../../../core/venue/venue-layout';
import { StadiumSectorSpec, StadiumSpec } from '../../../../core/venue/venue-spec';

/** What the camera and the overlays need to know about a section. */
export interface SectorFrame {
  /** Middle of the section, on its seats. */
  centre: Vec3;
  /** Unit vector on the floor, from the section towards the pitch. */
  inward: Vec3;
  /** Length of the front row. */
  width: number;
  /** Distance from the front row to the back row. */
  depth: number;
  /** Height from the front row to the back row. */
  rise: number;
}

function middleDegrees(sector: StadiumSectorSpec): number {
  return (sector.from + sector.to) / 2;
}

/** The section of the spec, or null for the standing field. */
export function findSector(spec: StadiumSpec, sectorId: string): StadiumSectorSpec | null {
  return spec.sectors.find((sector) => sector.id === sectorId) ?? null;
}

export function sectorFrame(spec: StadiumSpec, sectorId: string): SectorFrame {
  const sector = findSector(spec, sectorId);
  if (!sector) {
    const { radiusX, radiusZ } = spec.field;
    // The standing field, seen from the end opposite the stage.
    return {
      centre: { x: 0, y: 0, z: 0 },
      inward: { x: 1, y: 0, z: 0 },
      width: radiusZ * 2,
      depth: radiusX * 2,
      rise: 0,
    };
  }
  const tier = tierOf(spec, sector.tier);
  const front = rowPlace(tier, sector, 0);
  const back = rowPlace(tier, sector, sector.rowSeats.length - 1);
  const degrees = middleDegrees(sector);
  const near = ringPoint(spec.footprint, degrees, front.offset);
  const far = ringPoint(spec.footprint, degrees, back.offset);
  const depth = Math.hypot(far.x - near.x, far.z - near.z);
  const first = ringPoint(spec.footprint, sector.from, front.offset);
  const last = ringPoint(spec.footprint, sector.to, front.offset);
  return {
    centre: {
      x: (near.x + far.x) / 2,
      y: (front.height + back.height) / 2,
      z: (near.z + far.z) / 2,
    },
    inward: { x: (near.x - far.x) / depth, y: 0, z: (near.z - far.z) / depth },
    width: Math.hypot(last.x - first.x, last.z - first.z),
    depth,
    rise: back.height - front.height,
  };
}

/**
 * The place "Ver desde acá" looks from: the feet of the middle seat of the middle row, or
 * the middle of the field.
 */
export function representativeSeat(spec: StadiumSpec, sectorId: string): Vec3 {
  const sector = findSector(spec, sectorId);
  if (!sector) {
    return { x: 0, y: 0, z: 0 };
  }
  const row = Math.floor(sector.rowSeats.length / 2);
  const count = sector.rowSeats[row];
  return seatPosition(spec, sector, row, Math.floor(count / 2), count);
}

/** Outline of a section on the floor plan, front edge first. */
export function sectorOutline(spec: StadiumSpec, sectorId: string, steps = 8): Vec3[] {
  const sector = findSector(spec, sectorId);
  if (!sector) {
    return [];
  }
  const tier = tierOf(spec, sector.tier);
  const edge = (rowIndex: number, side: -1 | 1) => {
    const { offset, height } = rowPlace(tier, sector, rowIndex);
    return Array.from({ length: steps + 1 }, (_, step) => {
      const degrees = sector.from + ((sector.to - sector.from) * step) / steps;
      const point = ringPoint(spec.footprint, degrees, offset + (side * tier.rowDepth) / 2);
      return { x: point.x, y: height, z: point.z };
    });
  };
  return [...edge(0, -1), ...edge(sector.rowSeats.length - 1, 1).reverse()];
}
