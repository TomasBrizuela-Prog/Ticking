import { VenueLayout } from '../../core/venue/venue-layout';
import { BowlSectorSpec, BowlSpec, StandingSpec, VenueSpec } from '../../core/venue/venue-spec';
import { sectorOutline } from '../seat-selection/scene/night/stadium-frames';

/** One piece of the plan: a filled area, or a line of seats when it has a stroke width. */
export interface MapShape {
  zoneId: string;
  d: string;
  strokeWidth: number | null;
}

/** A venue seen from above. Horizontal is x and vertical is z, in the units of the spec. */
export interface MiniMapPlan {
  viewBox: string;
  shapes: MapShape[];
  stage: { x: number; y: number; width: number; height: number };
}

interface Point {
  x: number;
  z: number;
}

const ARC_STEP = 6;

function path(points: readonly Point[], closed: boolean): string {
  const coordinates = points.map((point) => `${point.x.toFixed(1)} ${point.z.toFixed(1)}`);
  return `M${coordinates.join('L')}${closed ? 'Z' : ''}`;
}

function ellipse(radiusX: number, radiusZ: number): string {
  return `M${-radiusX} 0a${radiusX} ${radiusZ} 0 1 0 ${radiusX * 2} 0a${radiusX} ${radiusZ} 0 1 0 ${-radiusX * 2} 0Z`;
}

function viewBoxAround(x: number, z: number): string {
  return `${-x} ${-z} ${x * 2} ${z * 2}`;
}

export function miniMapPlan(spec: VenueSpec, layout: VenueLayout): MiniMapPlan {
  switch (spec.generator) {
    case 'stadium':
      return stadiumPlan(spec, layout);
    case 'bowl':
      return bowlPlan(spec);
    case 'standing':
      return standingPlan(spec);
    default:
      return rowsPlan(layout);
  }
}

function stadiumPlan(
  spec: Extract<VenueSpec, { generator: 'stadium' }>,
  layout: VenueLayout,
): MiniMapPlan {
  const reach = Math.max(...spec.tiers.map((tier) => tier.offset + tier.rowDepth * 36));
  const sections = spec.sectors.map((sector) => ({
    zoneId: sector.zoneId,
    d: path(sectorOutline(spec, sector.id, 4), true),
    strokeWidth: null,
  }));
  const field = layout.field!;
  const { x, z, width, depth } = spec.stage;
  return {
    viewBox: viewBoxAround(spec.footprint.radiusX + reach, spec.footprint.radiusZ + reach),
    shapes: [
      { zoneId: spec.field.zoneId, d: ellipse(field.radiusX, field.radiusZ), strokeWidth: null },
      ...sections,
    ],
    stage: { x: x - width / 2, y: z - depth / 2, width, height: depth },
  };
}

/** The parts of an arc that are not taken by the stage. */
function withoutGap([from, to]: [number, number], [start, end]: [number, number]) {
  const parts: [number, number][] = [
    [from, Math.min(to, start)],
    [Math.max(from, end), to],
  ];
  return parts.filter(([a, b]) => b > a);
}

function bowlBand(spec: BowlSpec, sector: BowlSectorSpec, [from, to]: [number, number]): string {
  const inner = spec.tiers[Math.min(...sector.tiers)];
  const outer = spec.tiers[Math.max(...sector.tiers)];
  const steps = Math.max(1, Math.ceil((to - from) / ARC_STEP));
  const ring = (radiusX: number, radiusZ: number) =>
    Array.from({ length: steps + 1 }, (_, index) => {
      const radians = ((from + ((to - from) * index) / steps) * Math.PI) / 180;
      return { x: Math.cos(radians) * radiusX, z: Math.sin(radians) * radiusZ };
    });
  return path(
    [
      ...ring(inner.radiusX - spec.tierWidth / 2, inner.radiusZ - spec.tierDepth / 2),
      ...ring(outer.radiusX + spec.tierWidth / 2, outer.radiusZ + spec.tierDepth / 2).reverse(),
    ],
    true,
  );
}

function bowlPlan(spec: BowlSpec): MiniMapPlan {
  const last = spec.tiers[spec.tiers.length - 1];
  const { field, stage } = spec;
  return {
    viewBox: viewBoxAround(last.radiusX + spec.tierWidth, last.radiusZ + spec.tierDepth),
    shapes: [
      { zoneId: field.zoneId, d: ellipse(field.radiusX, field.radiusZ), strokeWidth: null },
      ...spec.sectors.flatMap((sector) =>
        sector.arcs
          .flatMap((arc) => withoutGap(arc, stage.gap))
          .map((arc) => ({
            zoneId: sector.zoneId,
            d: bowlBand(spec, sector, arc),
            strokeWidth: null,
          })),
      ),
    ],
    stage: {
      x: stage.x - stage.width / 2,
      y: stage.z - stage.depth / 2,
      width: stage.width,
      height: stage.depth,
    },
  };
}

/** Theatres and cinemas: one line per row of each sector. */
function rowsPlan(layout: VenueLayout): MiniMapPlan {
  const rows = new Map<string, { zoneId: string; points: Point[] }>();
  for (const seat of layout.seats) {
    const key = `${seat.sectorId}:${seat.row}`;
    const row = rows.get(key) ?? { zoneId: seat.zoneId, points: [] };
    row.points.push(seat.position);
    rows.set(key, row);
  }
  const spacing = layout.seatRadius * 2;
  const xs = layout.seats.map((seat) => seat.position.x);
  const zs = layout.seats.map((seat) => seat.position.z);
  const stage = {
    x: -layout.stage.width / 2,
    y: layout.stage.position.z - spacing,
    width: layout.stage.width,
    height: spacing,
  };
  const left = Math.min(stage.x, ...xs) - spacing;
  const right = Math.max(stage.x + stage.width, ...xs) + spacing;
  const top = Math.min(stage.y, ...zs) - spacing;
  const bottom = Math.max(...zs) + spacing * 2;
  return {
    viewBox: `${left} ${top} ${right - left} ${bottom - top}`,
    shapes: [...rows.values()].map(({ zoneId, points }) => ({
      zoneId,
      d: path(points, false),
      strokeWidth: spacing,
    })),
    stage,
  };
}

/** Areas one behind another, each as deep as its share of the capacity. */
function standingPlan(spec: StandingSpec): MiniMapPlan {
  const width = 200;
  const total = spec.areas.reduce((sum, area) => sum + area.capacity, 0);
  let y = 36;
  const shapes = spec.areas.map((area) => {
    const height = Math.max(24, (area.capacity / total) * 140);
    const d = `M0 ${y}h${width}v${height}h${-width}Z`;
    y += height + 6;
    return { zoneId: area.zoneId, d, strokeWidth: null };
  });
  return {
    viewBox: `-8 -8 ${width + 16} ${y + 10}`,
    shapes,
    stage: { x: 50, y: 0, width: 100, height: 24 },
  };
}
