import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ORDERS_REPOSITORY } from '../data/repositories';

interface NavItem {
  label: string;
  fragment: string;
}

// There are no category pages yet, so each item jumps to the related section of the home.
const NAV_ITEMS: NavItem[] = [
  { label: 'Recitales', fragment: 'semana' },
  { label: 'Deportes', fragment: 'semana' },
  { label: 'Teatro', fragment: 'semana' },
  { label: 'Cine', fragment: 'cartelera' },
  { label: 'Festivales', fragment: 'ranking' },
];

@Component({
  selector: 'app-header',
  imports: [RouterLink],
  templateUrl: './app-header.html',
  styleUrl: './app-header.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppHeader {
  protected readonly navItems = NAV_ITEMS;
  private readonly tickets = toSignal(inject(ORDERS_REPOSITORY).getMyTickets(), {
    initialValue: [],
  });

  protected readonly nextTicketLabel = computed(() => {
    const next = this.tickets().find((ticket) => Date.parse(ticket.startsAt) >= Date.now());
    return next ? `Próxima: ${next.dateLabel.toLocaleLowerCase('es-AR')}` : 'Sin fechas próximas';
  });
}
