// Writes the Estadio Monumental spec into the backend seed, from the high level geometry below.
// Sources and assumptions: docs/venues/monumental.md.
//
//   node tools/venue-builder/make-monumental-spec.mjs
//
// The number of seats of every row is written into the spec on purpose: the Java and the
// TypeScript generators only count, so they cannot disagree because of floating point.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SEED = fileURLToPath(
  new URL('../../backend/src/main/resources/seed/venues.json', import.meta.url),
);

/** Lengths are in metres. x runs along the pitch and the stage stands at its negative end. */
const FOOTPRINT = { radiusX: 72, radiusZ: 54, exponent: 2.2 };
const SEAT_PITCH = 0.5;
/** Degrees kept free on each side of a section, for the aisle. */
const AISLE_DEGREES = 0.45;

const TIERS = [
  { id: 'baja', name: 'Baja', offset: 0, rowDepth: 0.75, height: 1.2, rise: 0.34 },
  { id: 'media', name: 'Media', offset: 25.5, rowDepth: 0.8, height: 15, rise: 0.45 },
  { id: 'alta', name: 'Alta', offset: 30, rowDepth: 0.75, height: 20, rise: 0.6 },
];

/** Angles in degrees: 0 points to the Sívori end and 180 to the Centenario end. */
const STANDS = [
  { id: 'sivori', name: 'Sívori', gate: 'F', from: -55, to: 55 },
  { id: 'sanmartin', name: 'San Martín', gate: 'K', from: 55, to: 125 },
  { id: 'centenario', name: 'Centenario', gate: 'A', from: 125, to: 235 },
  { id: 'belgrano', name: 'Belgrano', gate: 'C', from: 235, to: 305 },
];

/** How each level is cut. `ring` is a group of rows; `blocks` depends on the arc of the stand. */
const CUTS = [
  { tier: 'baja', blockDegrees: 24, rings: [{ label: 'inferior ', firstRow: 1, rows: 16 }, { label: 'superior ', firstRow: 17, rows: 16 }] },
  { tier: 'media', blockDegrees: 24, rings: [{ label: '', firstRow: 1, rows: 8 }] },
  { tier: 'alta', blockDegrees: 11, rings: [{ label: '', firstRow: 1, rows: 34 }] },
];

/** Final price of each zone, relative to the standing field. */
const PRICES = {
  campo: 1,
  'sivori-alta': 1.02,
  'sivori-media': 1.2,
  'sivori-baja': 1.45,
  'belgrano-alta': 1.12,
  'belgrano-media': 1.55,
  'belgrano-baja': 1.95,
  'sanmartin-alta': 1.2,
  'sanmartin-media': 1.6,
  'sanmartin-baja': 2.05,
};
const FIELD_PRICE = 9_240_000;

const round = (value, decimals = 3) => Number(value.toFixed(decimals));

/** Point of the superellipse whose radii are the footprint's grown by `offset`. */
function ringPoint(degrees, offset) {
  const radians = (degrees * Math.PI) / 180;
  const power = 2 / FOOTPRINT.exponent;
  const shape = (value) => Math.sign(value) * Math.abs(value) ** power;
  return [
    (FOOTPRINT.radiusX + offset) * shape(Math.cos(radians)),
    (FOOTPRINT.radiusZ + offset) * shape(Math.sin(radians)),
  ];
}

function arcLength(from, to, offset) {
  const steps = 60;
  let length = 0;
  let previous = ringPoint(from, offset);
  for (let step = 1; step <= steps; step++) {
    const point = ringPoint(from + ((to - from) * step) / steps, offset);
    length += Math.hypot(point[0] - previous[0], point[1] - previous[1]);
    previous = point;
  }
  return length;
}

function sectorsOf(stand, cut) {
  const tier = TIERS.find((candidate) => candidate.id === cut.tier);
  const blocks = Math.max(1, Math.round((stand.to - stand.from) / cut.blockDegrees));
  const width = (stand.to - stand.from) / blocks;
  return cut.rings.flatMap((ring) =>
    Array.from({ length: blocks }, (_, block) => {
      const from = stand.from + block * width + AISLE_DEGREES;
      const to = stand.from + (block + 1) * width - AISLE_DEGREES;
      const letter = String.fromCharCode(65 + block);
      const slug = ring.label ? `-${ring.label.trim()}` : '';
      const rowSeats = Array.from({ length: ring.rows }, (_, row) => {
        const offset = tier.offset + (ring.firstRow - 1 + row) * tier.rowDepth;
        return Math.floor(arcLength(from, to, offset) / SEAT_PITCH);
      });
      return {
        id: `${stand.id}-${tier.id}${slug}-${letter.toLowerCase()}`,
        name: `${stand.name} ${tier.name.toLowerCase()} ${ring.label}${letter}`,
        zoneId: `${stand.id}-${tier.id}`,
        gate: stand.gate,
        stand: stand.id,
        tier: tier.id,
        from: round(from),
        to: round(to),
        firstRow: ring.firstRow,
        rowSeats,
      };
    }),
  );
}

/** The Centenario stand stays behind the stage, so nothing is sold there. */
const onSale = STANDS.filter((stand) => stand.id !== 'centenario');

const zones = Object.entries(PRICES).map(([id, factor]) => {
  const [standId, tierId] = id.split('-');
  const stand = STANDS.find((candidate) => candidate.id === standId);
  const name = stand ? `${stand.name} ${tierId}` : 'Campo de pie';
  return { id, name, referencePrice: Math.round((FIELD_PRICE * factor) / 100_000) * 100_000 };
});

const spec = {
  generator: 'stadium',
  id: 'monumental',
  model: 'monumental',
  revision: 2,
  name: 'Estadio Más Monumental',
  zones,
  pitch: { length: 105, width: 70 },
  footprint: FOOTPRINT,
  seatPitch: SEAT_PITCH,
  tiers: TIERS,
  stands: STANDS,
  sectors: CUTS.flatMap((cut) => onSale.flatMap((stand) => sectorsOf(stand, cut))),
  field: {
    sectorId: 'campo',
    name: 'Campo de pie',
    label: 'Campo',
    zoneId: 'campo',
    gate: 'B',
    radiusX: 58,
    radiusZ: 42,
    capacity: 16000,
  },
  stage: {
    configuration: 'end',
    label: 'Escenario',
    x: -62,
    z: 0,
    width: 20,
    depth: 52,
    height: 2.4,
    runwayLength: 34,
    screen: { width: 34, height: 15 },
  },
  // The stadium has no roof over its stands: the only one is the stage's.
  roof: { kind: 'stage', height: 24 },
  lightTowers: [
    { x: -4, z: -26, height: 14 },
    { x: -4, z: 26, height: 14 },
    { x: 36, z: -18, height: 14 },
    { x: 36, z: 18, height: 14 },
  ],
};

const venues = JSON.parse(readFileSync(SEED, 'utf8'));
const index = venues.findIndex((venue) => venue.id === 'monumental');
venues[index] = { id: 'monumental', city: venues[index].city, spec };
writeFileSync(SEED, JSON.stringify(venues));

const seats = spec.sectors.reduce(
  (total, sector) => total + sector.rowSeats.reduce((sum, count) => sum + count, 0),
  0,
);
const byZone = {};
for (const sector of spec.sectors) {
  byZone[sector.zoneId] =
    (byZone[sector.zoneId] ?? 0) + sector.rowSeats.reduce((sum, count) => sum + count, 0);
}
console.log(`sectors ${spec.sectors.length}, seats ${seats}, spec ${JSON.stringify(spec).length} chars`);
console.log(byZone);
console.log('largest sector', Math.max(...spec.sectors.map((s) => s.rowSeats.reduce((a, b) => a + b, 0))));
