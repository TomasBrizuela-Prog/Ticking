import { generateVenue } from '../../core/venue/venue-generator';
import { buildVenueSpec, defaultForm, formFromSpec, VENUE_LIMITS } from './venue-form';

describe('venue form', () => {
  const seats = (rows: number, perRow: number) =>
    generateVenue(buildVenueSpec('v', { ...defaultForm(), rows, seats: perRow })).seats.length;

  it('builds a room the generator can draw', () => {
    expect(seats(6, 12)).toBe(72);
  });

  it('keeps numbers inside the editor limits', () => {
    const [, maxRows] = VENUE_LIMITS.rows.room;
    const [minSeats] = VENUE_LIMITS.seats.room;

    expect(seats(500, 0)).toBe(maxRows * minSeats);
  });

  it('builds a stadium with seats and a standing field', () => {
    const layout = generateVenue(
      buildVenueSpec('v', { ...defaultForm(), kind: 'bowl', rows: 4, seats: 60 }),
    );

    expect(layout.seats.length).toBeGreaterThan(0);
  });

  it('reads back what it built', () => {
    const form = { ...defaultForm(), name: 'Sala 3', rows: 8, seats: 14 };

    expect(formFromSpec(buildVenueSpec('v', form))).toEqual(form);
  });
});
