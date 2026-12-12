import { StadiumSectorSpec, StadiumSpec, StadiumTierSpec } from './venue-spec';
import { Vec3 } from './venue-layout';

/**
 * Where things are in a stadium. The Blender builder mirrors these formulas
 * (tools/venue-builder/bpy/geometry.py): change both together.
 */

export function ringPoint(
  footprint: StadiumSpec['footprint'],
  degrees: number,
  offset: number,
): { x: number; z: number } {
  const radians = (degrees * Math.PI) / 180;
  const power = 2 / footprint.exponent;
  const shape = (value: number) => Math.sign(value) * Math.abs(value) ** power;
  return {
    x: (footprint.radiusX + offset) * shape(Math.cos(radians)),
    z: (footprint.radiusZ + offset) * shape(Math.sin(radians)),
  };
}

export function tierOf(spec: StadiumSpec, tierId: string): StadiumTierSpec {
  const tier = spec.tiers.find((candidate) => candidate.id === tierId);
  if (!tier) {
    throw new Error(`Venue ${spec.id} has no tier ${tierId}`);
  }
  return tier;
}

/** Offset from the footprint and height of one row of a sector, counted from its front. */
export function rowPlace(
  tier: StadiumTierSpec,
  sector: StadiumSectorSpec,
  rowIndex: number,
): { offset: number; height: number } {
  const step = sector.firstRow - 1 + rowIndex;
  return { offset: tier.offset + step * tier.rowDepth, height: tier.height + step * tier.rise };
}

/** Feet of the seat number `index` (from 0) of a row of `count` seats. */
export function seatPosition(
  spec: StadiumSpec,
  sector: StadiumSectorSpec,
  rowIndex: number,
  index: number,
  count: number,
): Vec3 {
  const { offset, height } = rowPlace(tierOf(spec, sector.tier), sector, rowIndex);
  const degrees = sector.from + ((sector.to - sector.from) * (index + 0.5)) / count;
  const { x, z } = ringPoint(spec.footprint, degrees, offset);
  return { x, y: height, z };
}
