// Gives the seeded Monumental events one price per zone of the stadium, keeping the price of
// the standing field each event already had.
//
//   node tools/venue-builder/reprice-seed-events.mjs

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const seed = (name) =>
  fileURLToPath(new URL(`../../backend/src/main/resources/seed/${name}`, import.meta.url));

const spec = JSON.parse(readFileSync(seed('venues.json'), 'utf8')).find(
  (venue) => venue.id === 'monumental',
).spec;
const fieldReference = spec.zones.find((zone) => zone.id === 'campo').referencePrice;

const original = readFileSync(seed('events.json'), 'utf8');
const events = JSON.parse(original);
for (const event of events.filter((entry) => entry.venueId === 'monumental')) {
  const field = event.prices.find((price) => price.zoneId === 'campo').basePrice;
  event.prices = spec.zones.map((zone) => {
    // Final prices are whole thousands of pesos; the base price excludes the 10% fee.
    const final = Math.round((field * 1.1 * zone.referencePrice) / fieldReference / 100_000);
    return { zoneId: zone.id, zoneName: zone.name, basePrice: Math.round((final * 100_000) / 1.1) };
  });
}
const lineBreaks = original.trim().includes('\n') ? 2 : 0;
writeFileSync(seed('events.json'), JSON.stringify(events, null, lineBreaks) + (original.endsWith('\n') ? '\n' : ''));
