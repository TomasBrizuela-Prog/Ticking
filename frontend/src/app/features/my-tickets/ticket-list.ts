import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Ticket } from '../../core/data/models';
import { ORDERS_REPOSITORY } from '../../core/data/repositories';
import { Button } from '../../shared/button/button';
import { HoloStripe } from '../../shared/holo-stripe/holo-stripe';
import { groupByEvent } from './group-tickets';

@Component({
  selector: 'app-ticket-list',
  imports: [Button, HoloStripe, RouterLink],
  templateUrl: './ticket-list.html',
  styleUrl: './ticket-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketList {
  protected readonly tickets = toSignal(inject(ORDERS_REPOSITORY).getMyTickets());

  protected readonly sections = computed(() => {
    const tickets = this.tickets() ?? [];
    const isUpcoming = (ticket: Ticket) => Date.parse(ticket.startsAt) >= Date.now();
    return [
      { title: 'Próximas', groups: groupByEvent(tickets.filter(isUpcoming)) },
      { title: 'Anteriores', groups: groupByEvent(tickets.filter((t) => !isUpcoming(t))) },
    ].filter((section) => section.groups.length > 0);
  });
}
