import { TestBed } from '@angular/core/testing';
import { provideTestData } from '../../../testing/venue-fixtures';
import { HOLD_DURATION_MS } from '../../../testing/mocks/mock-inventory.repository';
import { standingLabel } from './seat-label';
import { SeatSelectionStore } from './seat-selection.store';

describe('SeatSelectionStore', () => {
  let store: SeatSelectionStore;

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ now: new Date('2027-01-01T12:00:00Z') });
    TestBed.configureTestingModule({ providers: [...provideTestData(), SeatSelectionStore] });
    store = TestBed.inject(SeatSelectionStore);
    store.load('bad-bunny');
  });

  afterEach(() => vi.useRealTimers());

  const available = () =>
    [...store.seatStatuses()].filter(([, status]) => status === 'available').map(([id]) => id);

  it('holds the selected seats and replaces the hold when the selection changes', () => {
    const [first, second] = available();

    store.toggleSeat(first);
    const firstHold = store.hold();
    store.toggleSeat(second);

    expect(store.hold()?.id).not.toBe(firstHold?.id);
    expect(store.hold()?.seats.map((seat) => seat.seatId)).toEqual([first, second]);
  });

  it('releases the hold when nothing is selected', () => {
    const [first] = available();

    store.toggleSeat(first);
    store.toggleSeat(first);

    expect(store.hold()).toBeNull();
  });

  it('does not select more seats than the quantity', () => {
    const [a, b, c] = available();

    [a, b, c].forEach((id) => store.toggleSeat(id));

    expect(store.selectedSeats()).toHaveLength(2);
    expect(store.message()).toContain('Ya elegiste 2 lugares');
  });

  it('drops the extra seats when the quantity goes down', () => {
    store.selectBest();

    store.setQuantity(1);

    expect(store.selectedSeats()).toHaveLength(1);
    expect(store.hold()?.seats).toHaveLength(1);
  });

  it('releases the seats and explains why when the hold expires', () => {
    store.selectBest();
    TestBed.tick();

    vi.advanceTimersByTime(HOLD_DURATION_MS);
    TestBed.tick();

    expect(store.hold()).toBeNull();
    expect(store.selectedSeats()).toEqual([]);
    expect(store.message()).toContain('Se venció tu reserva');
  });
});

describe('SeatSelectionStore with standing places', () => {
  let store: SeatSelectionStore;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [...provideTestData(), SeatSelectionStore] });
    store = TestBed.inject(SeatSelectionStore);
    store.load('bad-bunny');
  });

  const seat = () => [...store.seatStatuses()].find(([, status]) => status === 'available')![0];

  it('holds the field by quantity, without seats', () => {
    store.selectStanding('campo');

    expect(store.hold()?.seats).toEqual([]);
    expect(store.hold()?.standing.map(({ zoneId, quantity }) => [zoneId, quantity])).toEqual([
      ['campo', 2],
    ]);
    expect(store.selectedStanding().map(standingLabel)).toEqual(['Campo de pie × 2']);
    expect(store.count()).toBe(2);
  });

  it('mixes a seat with the places left for the field', () => {
    store.toggleSeat(seat());

    store.selectStanding('campo');

    expect(store.hold()?.seats).toHaveLength(1);
    expect(store.hold()?.standing[0].quantity).toBe(1);
    expect(store.total()).toBe(store.hold()?.total);
  });

  it('replaces the seats when the field is chosen and nothing is left', () => {
    store.selectBest();

    store.selectStanding('campo');

    expect(store.selectedSeats()).toEqual([]);
    expect(store.count()).toBe(2);
  });

  it('releases the hold when the field is removed', () => {
    store.selectStanding('campo');

    store.removeStanding('campo');

    expect(store.hold()).toBeNull();
  });
});
