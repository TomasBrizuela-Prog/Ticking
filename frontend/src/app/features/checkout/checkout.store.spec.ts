import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { provideTestData } from '../../../testing/venue-fixtures';
import { INVENTORY_REPOSITORY, ORDERS_REPOSITORY } from '../../core/data/repositories';
import { HOLD_DURATION_MS } from '../../../testing/mocks/mock-inventory.repository';
import { CheckoutStore, VERIFY_EVERY_MS } from './checkout.store';

describe('CheckoutStore', () => {
  let store: CheckoutStore;
  let orderId: string;

  beforeEach(async () => {
    localStorage.clear();
    vi.useFakeTimers({ now: new Date('2027-01-01T12:00:00Z') });
    TestBed.configureTestingModule({ providers: [...provideTestData(), CheckoutStore] });
    const inventory = TestBed.inject(INVENTORY_REPOSITORY);
    // A standing place is always available for this event.
    const hold = await firstValueFrom(
      inventory.createHold(
        'bad-bunny',
        'bad-bunny-1',
        { seats: [], standing: [{ zoneId: 'campo', quantity: 1 }] },
        'key',
      ),
    );
    orderId = (await firstValueFrom(TestBed.inject(ORDERS_REPOSITORY).createOrder(hold.id))).id;
    store = TestBed.inject(CheckoutStore);
  });

  afterEach(() => vi.useRealTimers());

  const pay = (simulatedOutcome?: 'rejected' | 'pending') =>
    store.pay({ buyerEmail: 'a@b.com', simulatedOutcome });

  it('goes from loading to ready and knows how to take payments', () => {
    expect(store.status()).toBe('loading');

    store.load(orderId);

    expect(store.status()).toBe('ready');
    expect(store.event()?.id).toBe('bad-bunny');
    expect(store.payments()?.provider).toBe('simulated');
  });

  it('reports an unknown order', () => {
    store.load('missing');

    expect(store.status()).toBe('notFound');
  });

  it('approves a payment', () => {
    store.load(orderId);

    pay();

    expect(store.status()).toBe('approved');
    expect(store.canPay()).toBe(false);
  });

  it('retries a rejected payment with a new order while the hold is valid', () => {
    store.load(orderId);

    pay('rejected');
    expect(store.status()).toBe('rejected');
    expect(store.canPay()).toBe(true);

    pay();
    expect(store.status()).toBe('approved');
    expect(store.order()?.id).not.toBe(orderId);
  });

  it('keeps checking a payment in process until it is decided', () => {
    store.load(orderId);

    pay('pending');
    expect(store.status()).toBe('pending');
    expect(store.canPay()).toBe(false);
    TestBed.tick();

    vi.advanceTimersByTime(VERIFY_EVERY_MS);

    expect(store.status()).toBe('approved');
  });

  it('expires when the hold runs out and ignores further payments', () => {
    store.load(orderId);
    TestBed.tick();

    vi.advanceTimersByTime(HOLD_DURATION_MS);
    TestBed.tick();

    expect(store.status()).toBe('expired');
    pay();
    expect(store.status()).toBe('expired');
  });
});
