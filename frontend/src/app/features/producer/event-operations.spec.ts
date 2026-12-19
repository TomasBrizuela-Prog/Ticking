import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ProducerEvent } from '../../core/backoffice/backoffice.models';
import { PRODUCER_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { EventOperations } from './event-operations';

describe('EventOperations', () => {
  const event = {
    id: 'e1',
    name: 'Show de prueba',
    status: 'published',
    schedule: [
      { id: 'p1', startsAt: new Date(Date.now() + 86_400_000).toISOString(), cancelled: false },
    ],
  } as unknown as ProducerEvent;

  const repository = {
    getEvents: vi.fn(() => of([event])),
    getImpact: vi.fn(() => of({ orders: 3, tickets: 5, amount: 1100000, pendingPayments: 0 })),
    cancel: vi.fn(() => of(undefined)),
  };

  it('shows what a cancellation gives back before doing it', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: PRODUCER_REPOSITORY, useValue: repository },
        { provide: AuthService, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(EventOperations);
    fixture.componentRef.setInput('id', 'e1');
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const button = (label: string) =>
      [...element.querySelectorAll('button')].find((item) => item.textContent?.includes(label))!;

    button('Cancelar función').click();
    await fixture.whenStable();

    expect(element.textContent).toContain('Órdenes a reembolsar');
    expect(repository.cancel).not.toHaveBeenCalled();

    button('Sí, cancelar y reembolsar').click();
    await fixture.whenStable();

    expect(repository.cancel).toHaveBeenCalledWith('e1', 'p1');
  });
});
