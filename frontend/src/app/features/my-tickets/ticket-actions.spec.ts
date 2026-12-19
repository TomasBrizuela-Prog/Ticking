import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Order, Ticket } from '../../core/data/models';
import { ORDERS_REPOSITORY } from '../../core/data/repositories';
import { TicketActions } from './ticket-actions';

const DAY = 24 * 60 * 60 * 1000;

function ticket(changes: Partial<Ticket> = {}): Ticket {
  return {
    id: 't1',
    orderId: 'o1',
    startsAt: new Date(Date.now() + 10 * DAY).toISOString(),
    used: false,
    cancelled: false,
    pendingTransferTo: null,
    ...changes,
  } as Ticket;
}

describe('TicketActions', () => {
  const orders = {
    getOrder: vi.fn(() => of({ id: 'o1' } as Order)),
    transferTicket: vi.fn(() => of('pending' as const)),
  };

  async function render(shown: Ticket) {
    TestBed.configureTestingModule({
      providers: [{ provide: ORDERS_REPOSITORY, useValue: orders }],
    });
    const fixture = TestBed.createComponent(TicketActions);
    fixture.componentRef.setInput('ticket', shown);
    await fixture.whenStable();
    return fixture;
  }

  const textOf = (element: HTMLElement) => element.textContent?.replace(/\s+/g, ' ') ?? '';

  it('invites the recipient who has no account yet', async () => {
    const fixture = await render(ticket());
    const element: HTMLElement = fixture.nativeElement;
    element.querySelector<HTMLInputElement>('input')!.value = 'friend@example.com';

    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    expect(orders.transferTicket).toHaveBeenCalledWith('t1', 'friend@example.com');
    expect(textOf(element)).toContain('Le mandamos una invitación a friend@example.com.');
  });

  it('offers no transfer for a used or cancelled ticket', async () => {
    const fixture = await render(ticket({ used: true }));

    expect(fixture.nativeElement.querySelector('form')).toBeNull();
  });

  it('offers the refund while the reschedule window is open', async () => {
    orders.getOrder.mockReturnValueOnce(
      of({ id: 'o1', refundableUntil: new Date(Date.now() + DAY).toISOString() } as Order),
    );

    const fixture = await render(ticket());

    expect(textOf(fixture.nativeElement)).toContain('Pedir reembolso');
  });
});
