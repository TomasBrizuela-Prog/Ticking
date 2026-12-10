import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { provideTestData } from '../../../../testing/venue-fixtures';
import {
  EVENTS_REPOSITORY,
  EventsRepository,
  INVENTORY_REPOSITORY,
  InventoryRepository,
  ORDERS_REPOSITORY,
  OrdersRepository,
} from '../repositories';
import { HOLD_DURATION_MS } from './mock-inventory.repository';

describe('mock repositories', () => {
  let events: EventsRepository;
  let inventory: InventoryRepository;
  let orders: OrdersRepository;
  let freeSeats: string[];

  beforeEach(async () => {
    localStorage.clear();
    vi.useFakeTimers({ now: new Date('2027-01-01T12:00:00Z') });
    TestBed.configureTestingModule({ providers: provideTestData() });
    events = TestBed.inject(EVENTS_REPOSITORY);
    inventory = TestBed.inject(INVENTORY_REPOSITORY);
    orders = TestBed.inject(ORDERS_REPOSITORY);
    const { soldSeatIds } = await firstValueFrom(inventory.getInventory('bad-bunny'));
    const sold = new Set(soldSeatIds);
    freeSeats = Array.from({ length: 30 }, (_, i) => `monumental:platea-baja:1:${i + 1}`).filter(
      (id) => !sold.has(id),
    );
  });

  afterEach(() => vi.useRealTimers());

  const hold = (seats: string[], key: string) =>
    firstValueFrom(inventory.createHold('bad-bunny', seats, key));

  it('filters this week by city', async () => {
    for (const city of ['Córdoba', 'CABA', 'Rosario', 'Mendoza'] as const) {
      const found = await firstValueFrom(events.getThisWeek(city));

      expect(found.length).toBeGreaterThan(0);
      expect(found.every((event) => event.city === city)).toBe(true);
    }
  });

  it('prices the cheapest zone at the event "from" price', async () => {
    const { priceZones } = await firstValueFrom(inventory.getInventory('bad-bunny'));

    expect(priceZones.map((zone) => zone.price)).toEqual([
      9_240_000, 10_400_000, 11_200_000, 14_600_000, 18_900_000,
    ]);
  });

  it('returns the same hold for the same idempotency key', async () => {
    const first = await hold([freeSeats[0]], 'key-1');
    const again = await hold([freeSeats[1]], 'key-1');

    expect(again).toEqual(first);
  });

  it('keeps a single active hold per event', async () => {
    const first = await hold([freeSeats[0]], 'key-1');
    const second = await hold([freeSeats[1]], 'key-2');

    expect((await firstValueFrom(inventory.getActiveHold('bad-bunny')))?.id).toBe(second.id);
    await expect(firstValueFrom(orders.createOrder(first.id))).rejects.toThrow('HOLD_EXPIRED');
  });

  it('expires holds after ten minutes', async () => {
    const created = await hold([freeSeats[0]], 'key-1');
    expect(created.expiresAt - Date.now()).toBe(HOLD_DURATION_MS);

    vi.advanceTimersByTime(HOLD_DURATION_MS);

    expect(await firstValueFrom(inventory.getActiveHold('bad-bunny'))).toBeNull();
    await expect(firstValueFrom(orders.createOrder(created.id))).rejects.toThrow('HOLD_EXPIRED');
  });

  it('refuses seats that are already sold', async () => {
    await expect(hold(['monumental:sanmartin-alta:12:7'], 'key-1')).rejects.toThrow(
      'SEAT_UNAVAILABLE',
    );
  });

  it('issues one ticket per seat and marks them as sold once paid', async () => {
    const created = await hold(freeSeats.slice(0, 2), 'key-1');
    const order = await firstValueFrom(orders.createOrder(created.id));
    const before = (await firstValueFrom(orders.getMyTickets())).length;

    await firstValueFrom(orders.pay(order.id, { buyerEmail: 'a@b.com' }));
    await firstValueFrom(orders.pay(order.id, { buyerEmail: 'a@b.com' }));

    expect(await firstValueFrom(orders.getMyTickets())).toHaveLength(before + 2);
    const { soldSeatIds } = await firstValueFrom(inventory.getInventory('bad-bunny'));
    expect(soldSeatIds).toEqual(expect.arrayContaining(freeSeats.slice(0, 2)));
  });

  it('includes the service fee in the total instead of adding it', async () => {
    const created = await hold([freeSeats[0]], 'key-1');
    const order = await firstValueFrom(orders.createOrder(created.id));

    expect(order.total).toBe(created.total);
    expect(order.serviceFee).toBeGreaterThan(0);
    expect(order.serviceFee).toBeLessThan(order.total);
  });
});
