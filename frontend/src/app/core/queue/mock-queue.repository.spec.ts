import { TestBed } from '@angular/core/testing';
import { firstValueFrom, toArray } from 'rxjs';
import { MockQueueRepository, QUEUE_TICK_MS } from './mock-queue.repository';

describe('MockQueueRepository', () => {
  let queue: MockQueueRepository;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [MockQueueRepository, { provide: QUEUE_TICK_MS, useValue: 1 }],
    });
    queue = TestBed.inject(MockQueueRepository);
  });

  it('moves forward until the user is admitted', async () => {
    const states = await firstValueFrom(queue.join('the-weeknd').pipe(toArray()));
    const positions = states.flatMap((state) =>
      state.status === 'waiting' ? [state.position] : [],
    );

    expect(positions).toEqual([...positions].sort((a, b) => b - a));
    expect(states.at(-1)?.status).toBe('admitted');
  });

  it('reports sold out events without a wait', async () => {
    expect(await firstValueFrom(queue.join('argentina-brasil'))).toEqual({ status: 'soldOut' });
  });
});
