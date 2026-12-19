import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MockQueueRepository, queueState } from '../../../testing/mocks/mock-queue.repository';
import { provideTestData } from '../../../testing/venue-fixtures';
import { AuthService } from '../../core/auth/auth.service';
import { QueueAccess } from '../../core/queue/queue-access';
import { ENTER_DELAY_MS, QueuePage } from './queue-page';
import { formatMinutes, formatRemaining } from './wait-time';

describe('QueuePage', () => {
  async function setup() {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        ...provideTestData(),
        { provide: AuthService, useValue: { user: () => ({ emailVerified: true }) } },
        { provide: ENTER_DELAY_MS, useValue: 0 },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(QueuePage);
    fixture.componentRef.setInput('id', 'bad-bunny');
    fixture.componentRef.setInput('performance', 'p1');
    // Stable only after the first state, so just run what is pending.
    TestBed.tick();
    const states = TestBed.inject(MockQueueRepository).states;
    const show = async (changes: Parameters<typeof queueState>[0]) => {
      states.next(queueState(changes));
      await fixture.whenStable();
      return (fixture.nativeElement as HTMLElement).textContent ?? '';
    };
    return { show, navigate };
  }

  it('shows the place in the line and how long a disconnection is forgiven', async () => {
    const { show } = await setup();

    const text = await show({ position: 41, peopleAhead: 40, estimatedSeconds: 130 });

    expect(text).toContain('41');
    expect(text).toContain('Hay 40 personas antes que vos.');
    expect(text).toContain('Tiempo estimado: 3 minutos');
    expect(text).toContain('No cierres esta pestaña');
    expect(text).toContain('te guardamos el lugar 5 minutos');
  });

  it('keeps the turn and moves on to the seats', async () => {
    const { show, navigate } = await setup();
    const expiresAt = new Date(Date.now() + 900_000).toISOString();

    const text = await show({ status: 'ADMITTED', token: 'turn', expiresAt });
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(text).toContain('Es tu turno');
    expect(TestBed.inject(QueueAccess).isAdmitted('p1')).toBe(true);
    expect(navigate).toHaveBeenCalledWith(['/events', 'bad-bunny', 'seats'], expect.anything());
  });

  it('says when it is sold out, without asking to wait', async () => {
    const { show } = await setup();

    const text = await show({ status: 'SOLD_OUT' });

    expect(text).toContain('Entradas agotadas');
    expect(text).not.toContain('No cierres esta pestaña');
  });
});

describe('wait time', () => {
  it('reads as a clock or in minutes', () => {
    expect(formatRemaining(270)).toBe('4:30');
    expect(formatRemaining(3909)).toBe('1:05:09');
    expect(formatRemaining(2 * 86_400 + 3 * 3600)).toBe('2 días 3 h');
    expect(formatMinutes(20)).toBe('1 minuto');
  });
});
