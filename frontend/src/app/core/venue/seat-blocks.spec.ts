import { CINEMA_ROOM } from '../../../testing/venue-fixtures';
import { contiguousRuns, countBlocks, findBestSeats } from './seat-blocks';
import { generateVenue } from './venue-generator';

describe('best seats picker', () => {
  const { seats } = generateVenue(CINEMA_ROOM);
  const prices = new Map([
    ['general', 980_000],
    ['preferencial', 1_250_000],
  ]);
  const none = new Set<string>();
  const idsWhere = (predicate: (zoneId: string) => boolean) =>
    new Set(seats.filter((seat) => predicate(seat.zoneId)).map((seat) => seat.id));

  it('returns neighbouring seats of one row', () => {
    const best = findBestSeats({ seats, unavailable: none, quantity: 4, prices })!;

    expect(best).toHaveLength(4);
    expect(new Set(best.map((seat) => seat.row)).size).toBe(1);
    best.slice(1).forEach((seat, index) => expect(seat.number).toBe(best[index].number + 1));
  });

  it('prefers the best priced zone and the best view inside it', () => {
    const best = findBestSeats({ seats, unavailable: none, quantity: 2, prices })!;

    expect(best[0].zoneId).toBe('preferencial');
    // Row G is closest to the best viewing distance, and the pair sits in the middle.
    expect(best.map((seat) => `${seat.row}-${seat.number}`)).toEqual(['G-7', 'G-8']);
  });

  it('falls back to the cheaper zone when the better one is sold', () => {
    const unavailable = idsWhere((zone) => zone === 'preferencial');

    const best = findBestSeats({ seats, unavailable, quantity: 2, prices })!;

    expect(best[0].zoneId).toBe('general');
  });

  it('searches only the requested sector', () => {
    const best = findBestSeats({
      seats,
      unavailable: none,
      quantity: 2,
      prices,
      sectorId: 'general',
    })!;

    expect(best.every((seat) => seat.sectorId === 'general')).toBe(true);
  });

  it('returns null when no block is big enough', () => {
    // Aisles split every row into blocks of at most eight seats.
    expect(findBestSeats({ seats, unavailable: none, quantity: 9, prices })).toBeNull();
  });

  it('does not join seats across an aisle or a sold seat', () => {
    const row = seats.filter((seat) => seat.row === 'B');
    const sold = new Set([row.find((seat) => seat.number === 7)!.id]);

    expect(contiguousRuns(row, sold).map((run) => run.map((seat) => seat.number))).toEqual([
      [1, 2, 3],
      [4, 5, 6],
      [8, 9, 10, 11],
      [12, 13, 14],
    ]);
    expect(countBlocks(row, sold, 2)).toBe(5);
  });
});
