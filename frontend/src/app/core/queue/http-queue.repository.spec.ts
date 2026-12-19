import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { queueState } from '../../../testing/mocks/mock-queue.repository';
import { HttpQueueRepository, QUEUE_POLL_MS } from './http-queue.repository';
import { QueueState } from './queue.repository';
import { readEvents } from './sse';

const URL = '/api/queue/event/performance';
const waiting = queueState({ status: 'WAITING', position: 2, peopleAhead: 1 });
const admitted = queueState({ status: 'ADMITTED', token: 'turn' });
const frame = (state: QueueState) => `event:state\ndata:${JSON.stringify(state)}\n\n`;
const tick = () => new Promise((resolve) => setTimeout(resolve, 10));

describe('readEvents', () => {
  it('reads the complete events and leaves the one still arriving', () => {
    const text = `:alive\n\n${frame(waiting)}data:{"sta`;

    const { events, next } = readEvents<QueueState>(text, 0);

    expect(events).toEqual([waiting]);
    expect(text.slice(next)).toBe('data:{"sta');
  });
});

describe('HttpQueueRepository', () => {
  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        HttpQueueRepository,
        { provide: QUEUE_POLL_MS, useValue: 1 },
      ],
    });
    const states: string[] = [];
    let done = false;
    TestBed.inject(HttpQueueRepository)
      .join('event', 'performance')
      .subscribe({ next: (state) => states.push(state.status), complete: () => (done = true) });
    return {
      http: TestBed.inject(HttpTestingController),
      states,
      done: () => done,
    };
  }

  it('joins and follows the stream until admitted', () => {
    const { http, states, done } = setup();
    http.expectOne({ method: 'POST', url: URL }).flush(waiting);
    const stream = http.expectOne(`${URL}/stream`);

    stream.event({
      type: HttpEventType.DownloadProgress,
      loaded: 1,
      partialText: frame(waiting) + frame(admitted),
    } as never);

    expect(states).toEqual(['WAITING', 'WAITING', 'ADMITTED']);
    expect(done()).toBe(true);
    expect(stream.cancelled).toBe(true);
  });

  it('asks for the state when the stream fails, and says when the queue is down', async () => {
    const { http, states } = setup();
    http.expectOne(URL).flush(waiting);
    http.expectOne(`${URL}/stream`).error(new ProgressEvent('error'));

    await tick();
    http.expectOne(URL).flush('', { status: 503, statusText: 'Down' });
    await tick();
    http.expectOne(URL).flush(admitted);

    expect(states).toEqual(['WAITING', 'UNAVAILABLE', 'ADMITTED']);
  });

  it('tries to join again while the queue is down', async () => {
    const { http, states } = setup();
    http.expectOne(URL).flush('', { status: 503, statusText: 'Down' });

    await tick();
    http.expectOne({ method: 'POST', url: URL }).flush(queueState({ status: 'SOLD_OUT' }));
    http.expectNone(`${URL}/stream`);

    expect(states).toEqual(['UNAVAILABLE', 'SOLD_OUT']);
  });
});
