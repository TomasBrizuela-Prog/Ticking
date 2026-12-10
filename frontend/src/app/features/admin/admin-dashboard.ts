import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, map, Observable, of } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ADMIN_USERS_REPOSITORY } from '../../core/backoffice/admin-users.repository';
import {
  ADMIN_REPOSITORY,
  PRODUCER_REPOSITORY,
} from '../../core/backoffice/backoffice.repositories';
import { ORGANIZATIONS_REPOSITORY } from '../../core/backoffice/organizations.repository';
import { BarChart } from '../../shared/charts/bar-chart';
import { MeterList } from '../../shared/charts/meter-list';
import { Button } from '../../shared/button/button';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { formatPrice } from '../../shared/price/format-price';

const LISTED_EVENTS = 6;

/** A failed request leaves its figure blank instead of breaking the whole panel. */
function orNull<T>(request: Observable<T>): Observable<T | null> {
  return request.pipe(catchError(() => of(null)));
}

/** The admin's home: the state of the platform and how it is selling. */
@Component({
  selector: 'app-admin-dashboard',
  imports: [BarChart, Button, EmptyState, MeterList, RouterLink],
  templateUrl: './admin-dashboard.html',
  styleUrl: './admin-dashboard.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDashboard {
  private readonly repository = inject(ADMIN_REPOSITORY);
  protected readonly auth = inject(AuthService);

  protected readonly events = toSignal(orNull(inject(PRODUCER_REPOSITORY).getEvents()));
  private readonly venues = toSignal(
    orNull(this.repository.getVenues().pipe(map((list) => list.length))),
  );
  private readonly organizations = toSignal(
    orNull(
      inject(ORGANIZATIONS_REPOSITORY)
        .list()
        .pipe(map((list) => list.length)),
    ),
  );
  private readonly users = toSignal(
    orNull(
      inject(ADMIN_USERS_REPOSITORY)
        .list('', 0)
        .pipe(map((page) => page.total)),
    ),
  );
  protected readonly sales = toSignal(orNull(this.repository.getDashboard()));

  protected readonly listed = computed(() => this.events()?.slice(0, LISTED_EVENTS) ?? []);

  protected readonly figures = computed(() => {
    const events = this.events();
    const published = events?.filter((event) => event.status === 'published').length;
    return [
      { label: 'Shows publicados', value: published, path: '/producer/events' },
      {
        label: 'Borradores',
        value: events ? events.length - (published ?? 0) : undefined,
        path: '/producer/events',
      },
      { label: 'Salas', value: this.venues(), path: '/admin/venues' },
      { label: 'Productoras', value: this.organizations(), path: '/admin/organizations' },
      { label: 'Usuarios', value: this.users(), path: '/admin/users' },
    ];
  });

  protected readonly topEvents = computed(() =>
    (this.sales()?.topEvents ?? []).map(({ name, sold, capacity }) => ({
      label: name,
      ratio: sold / capacity,
      detail: `${sold.toLocaleString('es-AR')} de ${capacity.toLocaleString('es-AR')}`,
    })),
  );

  protected readonly price = formatPrice;
  protected readonly count = (value: number) => value.toLocaleString('es-AR');
}
