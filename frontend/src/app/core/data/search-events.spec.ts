import { filterEvents } from './search-events';
import { EventSummary } from './models';

const event = (changes: Partial<EventSummary>): EventSummary =>
  ({
    id: 'a',
    name: 'Duki',
    shortName: 'Duki',
    venue: 'Estadio Mario Kempes',
    city: 'Córdoba',
    category: 'recitales',
    startsAt: '2027-03-10T21:00:00',
    fromPrice: 3_000_000,
    ...changes,
  }) as EventSummary;

const EVENTS = [
  event({}),
  event({
    id: 'b',
    name: 'Hamlet',
    shortName: 'Hamlet',
    venue: 'Teatro San Martín',
    city: 'CABA',
    category: 'teatro',
    startsAt: '2027-02-01T20:00:00',
    fromPrice: 1_000_000,
  }),
];

const ids = (filters: Parameters<typeof filterEvents>[1]) =>
  filterEvents(EVENTS, filters).map((item) => item.id);

describe('filterEvents', () => {
  it('returns everything by date when there are no filters', () => {
    expect(ids({})).toEqual(['b', 'a']);
  });

  it('matches text ignoring case and accents', () => {
    expect(ids({ text: 'san martin' })).toEqual(['b']);
  });

  it('combines city, category and price', () => {
    expect(ids({ city: 'Córdoba', category: 'recitales' })).toEqual(['a']);
    expect(ids({ maxPrice: 1_500_000 })).toEqual(['b']);
    expect(ids({ city: 'Córdoba', category: 'teatro' })).toEqual([]);
  });

  it('includes both ends of the date range', () => {
    expect(ids({ from: '2027-03-10', to: '2027-03-10' })).toEqual(['a']);
  });
});
