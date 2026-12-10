import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ADMIN_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { BarChart } from '../../shared/charts/bar-chart';
import { MeterList } from '../../shared/charts/meter-list';
import { formatPrice } from '../../shared/price/format-price';

@Component({
  selector: 'app-admin-dashboard',
  imports: [BarChart, MeterList],
  template: `
    <div class="page">
      <h1 class="page-title">Resumen de la plataforma</h1>
      @if (dashboard(); as data) {
        <dl class="stats">
          <div class="panel">
            <dt>Recaudación</dt>
            <dd>{{ price(data.revenue) }}</dd>
          </div>
          <div class="panel">
            <dt>Entradas vendidas</dt>
            <dd>{{ count(data.ticketsSold) }}</dd>
          </div>
          <div class="panel">
            <dt>Shows publicados</dt>
            <dd>{{ data.publishedEvents }}</dd>
          </div>
          <div class="panel">
            <dt>Productoras</dt>
            <dd>{{ data.organizations }}</dd>
          </div>
        </dl>
        <div class="grid-2">
          <section class="panel" aria-labelledby="sales">
            <h2 id="sales" class="panel-title">Entradas vendidas por día</h2>
            <app-bar-chart caption="Entradas vendidas por día" [points]="data.salesPerDay" />
          </section>
          <section class="panel" aria-labelledby="top">
            <h2 id="top" class="panel-title">Shows con más ventas</h2>
            <app-meter-list [items]="topEvents()" />
          </section>
        </div>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDashboard {
  protected readonly dashboard = toSignal(inject(ADMIN_REPOSITORY).getDashboard());
  protected readonly price = formatPrice;
  protected readonly count = (value: number) => value.toLocaleString('es-AR');

  protected readonly topEvents = computed(() =>
    (this.dashboard()?.topEvents ?? []).map(({ name, sold, capacity }) => ({
      label: name,
      ratio: sold / capacity,
      detail: `${Math.round((sold / capacity) * 100)} % vendido`,
    })),
  );
}
