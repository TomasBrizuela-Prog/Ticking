import { CINEMA_BASE, CINEMA_ROOM, MONUMENTAL, THEATRE } from '../../../testing/venue-fixtures';
import { generateVenue } from './venue-generator';

describe('generateVenue', () => {
  const bowl = generateVenue(MONUMENTAL);
  const room = generateVenue(CINEMA_ROOM);

  it('creates the expected number of seats for each spec', () => {
    expect(bowl.seats).toHaveLength(486);
    expect(generateVenue(THEATRE).seats).toHaveLength(12 * 18);
    expect(generateVenue(CINEMA_BASE).seats).toHaveLength(10 * 14);
  });

  it('builds a bowl with eight tiers, five price zones and a standing field', () => {
    expect(bowl.tiers).toHaveLength(8);
    expect(bowl.zones).toHaveLength(5);
    expect(bowl.sectors.filter((sector) => sector.standing).map((s) => s.id)).toEqual(['campo']);
    for (const sector of bowl.sectors.filter((candidate) => !candidate.standing)) {
      expect(bowl.seats.some((seat) => seat.sectorId === sector.id)).toBe(true);
    }
  });

  it('gives every seat a unique id', () => {
    for (const layout of [bowl, room, generateVenue(THEATRE)]) {
      expect(new Set(layout.seats.map((seat) => seat.id)).size).toBe(layout.seats.length);
    }
  });

  it('leaves the stage gap without seats', () => {
    const [from, to] = MONUMENTAL.stage.gap;
    for (const seat of bowl.seats) {
      const tier = MONUMENTAL.tiers[seat.tierOrder];
      const degrees =
        (Math.atan2(seat.position.z / tier.radiusZ, seat.position.x / tier.radiusX) * 180) /
        Math.PI;
      const angle = (degrees + 360) % 360;
      expect(angle > from + 0.01 && angle < to - 0.01).toBe(false);
    }
  });

  it('applies the cinema patch on top of the base template', () => {
    const removed = CINEMA_ROOM.patch?.removed ?? [];
    const keys = room.seats.map((seat) => `${seat.row}-${seat.number}`);

    expect(room.seats).toHaveLength(10 * 14 - removed.length);
    expect(keys.filter((key) => removed.includes(key))).toEqual([]);
    expect(room.seats.filter((s) => s.wheelchair).map((s) => `${s.row}-${s.number}`)).toEqual([
      'A-3',
      'A-12',
    ]);
  });

  it('does not treat seats around a removed one as neighbours', () => {
    const seat = (number: number) => room.seats.find((s) => s.row === 'J' && s.number === number);

    expect(seat(6)?.block).not.toBe(seat(9)?.block);
  });
});
