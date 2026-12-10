import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { catchError, combineLatest, filter, of, startWith, switchMap } from 'rxjs';
import { Permission } from '../auth/auth.models';
import { AuthService } from '../auth/auth.service';
import { HasPermission } from '../auth/has-permission.directive';
import { CategoryId } from '../data/models';
import { ORDERS_REPOSITORY } from '../data/repositories';
import { initials } from '../../shared/initials/initials';

const NAV_ITEMS: { label: string; category: CategoryId }[] = [
  { label: 'Recitales', category: 'recitales' },
  { label: 'Deportes', category: 'deportes' },
  { label: 'Teatro', category: 'teatro' },
  { label: 'Cine', category: 'cine' },
  { label: 'Festivales', category: 'festivales' },
];

/** Work areas, each shown only to users allowed into it. */
const AREAS: { label: string; path: string; permission: Permission }[] = [
  { label: 'Admin', path: '/admin', permission: 'user:manage' },
  { label: 'Productor', path: '/producer', permission: 'report:read:own' },
  { label: 'Puerta', path: '/staff', permission: 'ticket:validate' },
];

@Component({
  selector: 'app-header',
  imports: [HasPermission, RouterLink],
  templateUrl: './app-header.html',
  styleUrl: './app-header.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppHeader {
  protected readonly navItems = NAV_ITEMS;
  protected readonly areas = AREAS;
  protected readonly initials = initials;
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly orders = inject(ORDERS_REPOSITORY);
  private readonly tickets = toSignal(
    combineLatest([
      toObservable(this.auth.user),
      this.router.events.pipe(
        filter((event) => event instanceof NavigationEnd && event.url.startsWith('/my-tickets')),
        startWith(null),
      ),
    ]).pipe(
      switchMap(([user]) =>
        user ? this.orders.getMyTickets().pipe(catchError(() => of([]))) : of([]),
      ),
    ),
    { initialValue: [] },
  );

  protected readonly nextTicketLabel = computed(() => {
    const next = this.tickets().find((ticket) => Date.parse(ticket.startsAt) >= Date.now());
    return next ? `Próxima: ${next.dateLabel.toLocaleLowerCase('es-AR')}` : 'Sin fechas próximas';
  });

  protected search(event: Event, query: string): void {
    event.preventDefault();
    void this.router.navigate(['/search'], { queryParams: { q: query.trim() || null } });
  }

  protected logout(): void {
    this.auth.logout().subscribe(() => void this.router.navigateByUrl('/'));
  }
}
