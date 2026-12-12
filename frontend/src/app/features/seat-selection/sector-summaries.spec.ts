import seed from '../../../../../backend/src/main/resources/seed/venues.json';
import { findBestSeats } from '../../core/venue/seat-blocks';
import { generateVenue } from '../../core/venue/venue-generator';
import { VenueSpec } from '../../core/venue/venue-spec';
import { boardContents } from './scene/night/signage';
import { fromPrice, seatsBySector, Stock, summarize } from './sector-summaries';

const spec = seed.find((venue) => venue.id === 'monumental')!.spec as unknown as VenueSpec;
const layout = generateVenue(spec);
const SECTOR = 'belgrano-media-a';

describe('stadium sections', () => {
  const grouped = seatsBySector(layout);
  const prices = new Map(layout.zones.map((zone, index) => [zone.id, 1_000_000 + index * 100]));
  const stock = (sold: Set<string> = new Set()): Stock => ({
    seats: grouped,
    sold,
    standing: new Map([['campo', 7]]),
    prices,
    quantity: 4,
  });
  const summaries = (sold?: Set<string>) =>
    layout.sectors.map((sector) => summarize(sector, stock(sold)));
  const of = (id: string, sold?: Set<string>) => summaries(sold).find((entry) => entry.id === id)!;

  it('counts the free seats and the groups that fit', () => {
    const all = grouped.get(SECTOR)!;
    const sold = new Set(all.slice(0, 10).map((seat) => seat.id));

    expect(of(SECTOR, sold).available).toBe(all.length - 10);
    expect(of('campo').available).toBe(7);
    expect(of('campo').blocks).toBe(1);
  });

  it('keeps the best seats together inside the chosen section', () => {
    const best = findBestSeats({
      seats: layout.seats,
      unavailable: new Set(),
      quantity: 4,
      prices,
      sectorId: SECTOR,
    })!;

    expect(best.every((seat) => seat.sectorId === SECTOR)).toBe(true);
    expect(new Set(best.map((seat) => seat.row)).size).toBe(1);
    expect(best.map((seat) => seat.number)).toEqual(best.map((_, index) => best[0].number + index));
  });

  it('announces the cheapest price of each stand and level on its ribbon', () => {
    const everySeat = new Set(
      layout.seats.filter((seat) => seat.sectorId.startsWith('sivori-media')).map(({ id }) => id),
    );
    const contents = boardContents(layout.stadium!, summaries(everySeat));

    expect(fromPrice(summaries(), 'belgrano', 'media')).toBe(prices.get('belgrano-media'));
    expect(contents.find((board) => board.key === 'belgrano_media')?.offer).toContain('desde $');
    expect(contents.find((board) => board.key === 'sivori_media')?.offer).toBe('agotado');
    expect(boardContents(layout.stadium!, [])[0].offer).toBe('');
  });
});
