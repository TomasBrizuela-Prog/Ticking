import expected from '../../../../../backend/src/test/resources/seat-maps.json';
import seed from '../../../../../backend/src/main/resources/seed/venues.json';
import { generateVenue } from './venue-generator';
import { VenueSpec } from './venue-spec';

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * The browser side of the parity check: the server test compares its seat maps against the
 * same fingerprints, so both generate the same seats, one by one.
 */
describe('seat parity with the server', () => {
  const specs = new Map(seed.map((venue) => [venue.id, venue.spec as unknown as VenueSpec]));

  it.each(expected)('generates the seats of $id', async ({ id, seats, sha256: fingerprint }) => {
    const layout = generateVenue({ ...specs.get(id)!, id });
    const gates = new Map(layout.sectors.map((sector) => [sector.id, sector.gate]));
    const listed = layout.seats
      .map((seat) => [seat.id, seat.zoneId, seat.sectorName, gates.get(seat.sectorId)].join('|'))
      .sort()
      .join('\n');

    expect(layout.seats).toHaveLength(seats);
    expect(await sha256(listed)).toBe(fingerprint);
  });
});
