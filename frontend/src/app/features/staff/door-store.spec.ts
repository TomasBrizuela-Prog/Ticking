import { TestBed } from '@angular/core/testing';
import { MockDatabase } from '../../../testing/mocks/mock-database';
import { DOOR_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { MockDoorRepository } from '../../../testing/mocks/mock-door.repository';
import { provideTestData } from '../../../testing/venue-fixtures';
import { DoorStore, REPEAT_WINDOW_MS } from './door-store';

describe('DoorStore', () => {
  let store: DoorStore;
  let code: string;
  let eventId: string;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        ...provideTestData(),
        DoorStore,
        { provide: DOOR_REPOSITORY, useClass: MockDoorRepository },
      ],
    });
    const ticket = TestBed.inject(MockDatabase)
      .getTickets()
      .find((candidate) => candidate.eventId === 'bad-bunny')!;
    code = ticket.token;
    eventId = ticket.eventId;
    store = TestBed.inject(DoorStore);
    store.load();
    await settle();
  });

  // The mock answers asynchronously even with no latency.
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

  async function check(value: string): Promise<string | undefined> {
    store.check(value);
    await settle();
    return store.last()?.outcome;
  }

  it('accepts a ticket once and then reports it as used', async () => {
    store.selectEvent(eventId);

    expect(await check(code)).toBe('valid');
    expect(await check(code)).toBe('used');
    expect(store.history().length).toBe(2);
  });

  it('rejects unknown codes', async () => {
    expect(await check('not-a-ticket')).toBe('invalid');
  });

  it('flags a ticket for another show without using it up', async () => {
    store.selectEvent('fantasma');
    expect(await check(code)).toBe('wrongEvent');

    store.selectEvent(eventId);
    expect(await check(code)).toBe('valid');
  });

  it('counts a QR held in front of the camera only once', async () => {
    store.selectEvent(eventId);
    store.scan(code, 1000);
    await settle();
    store.scan(code, 1500);
    await settle();

    expect(store.history().length).toBe(1);

    store.scan(code, 1500 + REPEAT_WINDOW_MS);
    await settle();

    expect(store.history().length).toBe(2);
  });
});
