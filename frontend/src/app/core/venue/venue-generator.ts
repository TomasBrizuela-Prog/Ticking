import { seatPosition } from './stadium-geometry';
import { ArcTier, LayoutSector, Seat, SlabTier, VenueLayout } from './venue-layout';
import {
  BowlSectorSpec,
  BowlSpec,
  RowsSpec,
  StadiumSpec,
  StandingSpec,
  VenueSpec,
} from './venue-spec';

/**
 * Turns a VenueSpec into seats and tier descriptors. Pure: no DOM and no rendering library,
 * so it can be unit tested and reused by anything that needs to know which seats exist.
 */
export function generateVenue(spec: VenueSpec): VenueLayout {
  switch (spec.generator) {
    case 'bowl':
      return generateBowl(spec);
    case 'stadium':
      return generateStadium(spec);
    case 'standing':
      return generateStanding(spec);
    default:
      return generateRows(spec);
  }
}

export function seatId(venueId: string, sectorId: string, row: string, number: number): string {
  return `${venueId}:${sectorId}:${row}:${number}`;
}

const TO_RADIANS = Math.PI / 180;

function isAisle(degrees: number, spec: BowlSpec): boolean {
  return degrees % spec.aisles.everyDegrees < spec.aisles.widthDegrees;
}

function isInStageGap(degrees: number, spec: BowlSpec): boolean {
  const [from, to] = spec.stage.gap;
  return degrees > from && degrees < to;
}

function generateBowlRow(spec: BowlSpec, sector: BowlSectorSpec, rowIndex: number): Seat[] {
  const tierOrder = sector.tiers[rowIndex];
  const tier = spec.tiers[tierOrder];
  const row = String(sector.firstRow + rowIndex);
  const seats: Seat[] = [];
  let number = 0;
  let block = 0;
  let blockHasSeats = false;
  const closeBlock = () => {
    if (blockHasSeats) {
      block++;
      blockHasSeats = false;
    }
  };

  for (const [from, to] of sector.arcs) {
    closeBlock();
    for (let slot = 0; slot < tier.seatSlots; slot++) {
      const degrees = (slot * 360) / tier.seatSlots;
      if (degrees < from || degrees >= to) {
        continue;
      }
      if (isAisle(degrees, spec) || isInStageGap(degrees, spec)) {
        closeBlock();
        continue;
      }
      number++;
      blockHasSeats = true;
      const x = Math.cos(degrees * TO_RADIANS) * tier.radiusX;
      const z = Math.sin(degrees * TO_RADIANS) * tier.radiusZ;
      seats.push({
        id: seatId(spec.id, sector.id, row, number),
        sectorId: sector.id,
        sectorName: sector.name,
        zoneId: sector.zoneId,
        row,
        number,
        block,
        tierOrder,
        position: { x, y: tier.height, z },
        wheelchair: false,
        quality: -Math.hypot(x - spec.stage.x, tier.height, z - spec.stage.z),
      });
    }
  }
  return seats;
}

function bowlSectors(spec: BowlSpec): LayoutSector[] {
  const standing: LayoutSector = {
    id: spec.field.sectorId,
    name: spec.field.name,
    zoneId: spec.field.zoneId,
    gate: spec.field.gate,
    standing: true,
    capacity: spec.field.capacity,
  };
  const seated = spec.sectors.map(({ id, name, zoneId, gate }) => ({
    id,
    name,
    zoneId,
    gate,
    standing: false,
    capacity: 0,
  }));
  return [standing, ...seated];
}

function generateBowl(spec: BowlSpec): VenueLayout {
  const seats = spec.sectors.flatMap((sector) =>
    sector.tiers.flatMap((_, rowIndex) => generateBowlRow(spec, sector, rowIndex)),
  );
  const [gapFrom, gapTo] = spec.stage.gap;
  // Each tier is a single arc that starts after the stage gap and ends before it.
  const tiers: ArcTier[] = spec.tiers.map((tier, order) => ({
    kind: 'arc',
    order,
    radiusX: tier.radiusX,
    radiusZ: tier.radiusZ,
    width: spec.tierWidth,
    depth: spec.tierDepth,
    height: tier.height,
    from: gapTo,
    to: gapFrom + 360,
  }));
  const outer = spec.tiers[spec.tiers.length - 1];

  return {
    id: spec.id,
    name: spec.name,
    zones: spec.zones,
    sectors: bowlSectors(spec),
    seats,
    tiers,
    stage: {
      kind: 'stage',
      label: spec.stage.label,
      position: { x: spec.stage.x, y: 0, z: spec.stage.z },
      width: spec.stage.width,
      height: spec.stage.height,
      depth: spec.stage.depth,
    },
    field: { label: spec.field.label, radiusX: spec.field.radiusX, radiusZ: spec.field.radiusZ },
    focus: { x: spec.stage.x, y: spec.stage.height, z: spec.stage.z },
    radius: outer.radiusX + spec.tierWidth,
    seatRadius: 4,
  };
}

/** Horizontal position of a seat in a row, leaving one empty slot per aisle. */
function columnX(spec: RowsSpec, number: number): number {
  const aislesBefore = spec.aisleAfter.filter((after) => after < number).length;
  const columns = spec.seatsPerRow + spec.aisleAfter.length;
  const column = number - 1 + aislesBefore;
  return (column - (columns - 1) / 2) * spec.seatSpacing;
}

function rowZ(spec: RowsSpec, rowIndex: number): number {
  return (rowIndex - (spec.rows.length - 1) / 2) * spec.rowSpacing;
}

function rowWidth(spec: RowsSpec): number {
  return (spec.seatsPerRow + spec.aisleAfter.length) * spec.seatSpacing;
}

function generateRow(spec: RowsSpec, rowIndex: number): Seat[] {
  const row = spec.rows[rowIndex];
  const sector = spec.sectors.find((candidate) => candidate.rows.includes(row));
  if (!sector) {
    throw new Error(`Row ${row} of venue ${spec.id} does not belong to any sector`);
  }
  const removed = new Set(spec.patch?.removed ?? []);
  const wheelchair = new Set(spec.patch?.wheelchair ?? []);
  const halfWidth = rowWidth(spec) / 2;
  const bestZ = rowZ(spec, spec.bestRowDepth * (spec.rows.length - 1));
  const seats: Seat[] = [];
  let block = 0;

  for (let number = 1; number <= spec.seatsPerRow; number++) {
    const key = `${row}-${number}`;
    if (removed.has(key)) {
      block++;
    } else {
      const x = columnX(spec, number);
      const z = rowZ(spec, rowIndex) - spec.curve * (x / halfWidth) ** 2;
      seats.push({
        id: seatId(spec.id, sector.id, row, number),
        sectorId: sector.id,
        sectorName: sector.name,
        zoneId: sector.zoneId,
        row,
        number,
        block,
        tierOrder: rowIndex,
        position: { x, y: (rowIndex + 1) * spec.rowRise, z },
        wheelchair: wheelchair.has(key),
        quality: -(Math.abs(z - bestZ) + Math.abs(x)),
      });
    }
    if (spec.aisleAfter.includes(number)) {
      block++;
    }
  }
  return seats;
}

function generateRows(spec: RowsSpec): VenueLayout {
  const seats = spec.rows.flatMap((_, rowIndex) => generateRow(spec, rowIndex));
  const width = rowWidth(spec) + spec.seatSpacing;
  const tiers: SlabTier[] = spec.rows.map((_, order) => ({
    kind: 'slab',
    order,
    z: rowZ(spec, order),
    width,
    depth: spec.rowSpacing,
    height: (order + 1) * spec.rowRise,
    curve: spec.curve,
  }));
  const frontZ = rowZ(spec, 0) - spec.front.distance;
  const isScreen = spec.generator === 'cinema';

  return {
    id: spec.id,
    name: spec.name,
    zones: spec.zones,
    sectors: spec.sectors.map(({ id, name, zoneId, gate }) => ({
      id,
      name,
      zoneId,
      gate,
      standing: false,
      capacity: 0,
    })),
    seats,
    tiers,
    stage: {
      kind: isScreen ? 'screen' : 'stage',
      label: spec.front.label,
      position: { x: 0, y: 0, z: frontZ },
      width: spec.front.width,
      height: spec.front.height,
      depth: spec.front.depth,
    },
    field: null,
    focus: { x: 0, y: spec.front.height / 2, z: frontZ },
    radius: Math.max(width / 2, Math.abs(frontZ)) + spec.seatSpacing * 2,
    seatRadius: spec.seatSpacing * 0.3,
  };
}

function generateStadiumSector(spec: StadiumSpec, index: number): Seat[] {
  const sector = spec.sectors[index];
  const seats: Seat[] = [];
  sector.rowSeats.forEach((count, rowIndex) => {
    const row = String(sector.firstRow + rowIndex);
    for (let number = 1; number <= count; number++) {
      const position = seatPosition(spec, sector, rowIndex, number - 1, count);
      seats.push({
        id: seatId(spec.id, sector.id, row, number),
        sectorId: sector.id,
        sectorName: sector.name,
        zoneId: sector.zoneId,
        row,
        number,
        // The aisles separate sections, so a whole row of a section is one block.
        block: 0,
        tierOrder: index,
        position,
        wheelchair: false,
        quality: -Math.hypot(position.x - spec.stage.x, position.y, position.z - spec.stage.z),
      });
    }
  });
  return seats;
}

function generateStadium(spec: StadiumSpec): VenueLayout {
  const { field, stage } = spec;
  const standing: LayoutSector = {
    id: field.sectorId,
    name: field.name,
    zoneId: field.zoneId,
    gate: field.gate,
    standing: true,
    capacity: field.capacity,
  };
  const seated: LayoutSector[] = spec.sectors.map(({ id, name, zoneId, gate, stand, tier }) => ({
    id,
    name,
    zoneId,
    gate,
    standing: false,
    capacity: 0,
    stand,
    level: tier,
  }));
  const outer = Math.max(...spec.tiers.map((tier) => tier.offset + tier.rowDepth * 40));

  return {
    id: spec.id,
    name: spec.name,
    zones: spec.zones,
    sectors: [standing, ...seated],
    seats: spec.sectors.flatMap((_, index) => generateStadiumSector(spec, index)),
    tiers: [],
    stage: {
      kind: 'stage',
      label: stage.label,
      position: { x: stage.x, y: 0, z: stage.z },
      width: stage.width,
      height: stage.height,
      depth: stage.depth,
    },
    field: { label: field.label, radiusX: field.radiusX, radiusZ: field.radiusZ },
    focus: { x: stage.x, y: stage.height + stage.screen.height / 2, z: stage.z },
    radius: spec.footprint.radiusX + outer,
    seatRadius: spec.seatPitch * 0.45,
    stadium: spec,
  };
}

function generateStanding(spec: StandingSpec): VenueLayout {
  return {
    id: spec.id,
    name: spec.name,
    zones: spec.zones,
    sectors: spec.areas.map(({ sectorId, name, zoneId, gate, capacity }) => ({
      id: sectorId,
      name,
      zoneId,
      gate,
      standing: true,
      capacity,
    })),
    seats: [],
    tiers: [],
    stage: {
      kind: 'stage',
      label: spec.stage.label,
      position: { x: 0, y: 0, z: 0 },
      width: 0,
      height: 0,
      depth: 0,
    },
    field: null,
    focus: { x: 0, y: 0, z: 0 },
    radius: 0,
    seatRadius: 0,
  };
}
