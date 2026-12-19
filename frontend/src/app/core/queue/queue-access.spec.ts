import { provideHttpClient, HttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { effect } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, convertToParamMap, provideRouter, UrlTree } from '@angular/router';
import { firstValueFrom, Observable } from 'rxjs';
import { MockQueueRepository } from '../../../testing/mocks/mock-queue.repository';
import { provideTestData } from '../../../testing/venue-fixtures';
import { QueueAccess, queueGuard, QueueTurn } from './queue-access';
import { QUEUE_HEADER, queueInterceptor } from './queue.interceptor';

const turn = (performanceId: string, expiresIn = 60_000): QueueTurn => ({
  eventId: 'bad-bunny',
  performanceId,
  token: `token-${performanceId}`,
  expiresAt: Date.now() + expiresIn,
});

describe('queue turns', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([queueInterceptor])),
        provideHttpClientTesting(),
        ...provideTestData(),
      ],
    });
  });

  it('sends the live turns with purchases only, and drops them once refused', () => {
    const access = TestBed.inject(QueueAccess);
    access.admit(turn('a'));
    access.admit(turn('b', -1));
    access.admit(turn('c'));
    const client = TestBed.inject(HttpClient);
    const http = TestBed.inject(HttpTestingController);

    client.get('/api/events').subscribe();
    client.post('/api/holds', {}).subscribe({ error: () => undefined });

    expect(http.expectOne('/api/events').request.headers.has(QUEUE_HEADER)).toBe(false);
    const hold = http.expectOne('/api/holds');
    expect(hold.request.headers.get(QUEUE_HEADER)).toBe('token-a,token-c');
    hold.flush({ code: 'QUEUE_REQUIRED' }, { status: 403, statusText: 'Forbidden' });
    expect(access.tokens()).toEqual([]);
  });

  it('can be forgotten from an effect, which then runs only once', () => {
    const access = TestBed.inject(QueueAccess);
    access.admit(turn('a'));
    let runs = 0;
    TestBed.runInInjectionContext(() =>
      effect(() => {
        // A runaway effect would hang the test: stop feeding it.
        if (++runs < 5) {
          access.forget('a');
        }
      }),
    );

    TestBed.tick();

    expect(runs).toBe(1);
    expect(access.tokens()).toEqual([]);
  });

  async function guard(query: Record<string, string>): Promise<boolean | string> {
    const route = {
      paramMap: convertToParamMap({ id: 'bad-bunny' }),
      queryParamMap: convertToParamMap(query),
    } as ActivatedRouteSnapshot;
    const result = TestBed.runInInjectionContext(() =>
      queueGuard(route, {} as never),
    ) as Observable<boolean | UrlTree>;
    const answer = await firstValueFrom(result);
    return typeof answer === 'boolean' ? answer : answer.toString();
  }

  it('sends whoever has no turn for a queued performance to the waiting room', async () => {
    TestBed.inject(MockQueueRepository).performances = [
      { eventId: 'bad-bunny', performanceId: 'p1', opensAt: null },
    ];

    expect(await guard({ performance: 'p1' })).toBe('/queue/bad-bunny?performance=p1');
    expect(await guard({ performance: 'other' })).toBe(true);

    TestBed.inject(QueueAccess).admit(turn('p1'));
    expect(await guard({ performance: 'p1' })).toBe(true);
  });
});
