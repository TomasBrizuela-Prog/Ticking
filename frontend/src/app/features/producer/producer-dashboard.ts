import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { PRODUCER_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { BarChart } from '../../shared/charts/bar-chart';
import { MeterList } from '../../shared/charts/meter-list';
import { formatPrice } from '../../shared/price/format-price';

const COUNT = new Intl.NumberFormat('es-AR');

@Component({
  selector: 'app-producer-dashboard',
  imports: [BarChart, MeterList],
  template: `
    <div class="page">
      <h1 class="page-title">Resumen de ventas</h1>
      @if (dashboard(); as data) {
        <dl class="stats">
          <div class="panel">
            <dt>Entradas vendidas</dt>
            <dd>{{ count(data.ticketsSold) }}</dd>
          </div>
          <div class="panel">
            <dt>Recaudación</dt>
            <dd>{{ price(data.revenue) }}</dd>
          </div>
          <div class="panel">
            <dt>Shows publicados</dt>
            <dd>{{ data.activeEvents }}</dd>
          </div>
        </dl>
        <div class="grid-2">
          <section class="panel" aria-labelledby="per-day">
            <h2 id="per-day" class="panel-title">Entradas vendidas por día</h2>
            <app-bar-chart caption="Entradas vendidas por día" [points]="data.salesPerDay" />
          </section>
          <section class="panel" aria-labelledby="occupancy">
            <h2 id="occupancy" class="panel-title">Ocupación por sector</h2>
            <app-meter-list [items]="occupancy()" />
          </section>
          <section class="panel" aria-labelledby="funnel">
            <h2 id="funnel" class="panel-title">Embudo de compra</h2>
            <app-meter-list [items]="funnel()" />
          </section>
        </div>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProducerDashboard {
  protected readonly dashboard = toSignal(inject(PRODUCER_REPOSITORY).getDashboard());
  protected readonly price = formatPrice;

  protected readonly occupancy = computed(() =>
    (this.dashboard()?.occupancy ?? []).map(({ sector, sold, capacity }) => ({
      label: sector,
      ratio: sold / capacity,
      detail: `${Math.round((sold / capacity) * 100)} % (${this.count(sold)} de ${this.count(capacity)})`,
    })),
  );

  protected readonly funnel = computed(() => {
    const steps = this.dashboard()?.funnel ?? [];
    const first = steps[0]?.count || 1;
    return steps.map(({ step, count }) => ({
      label: step,
      ratio: count / first,
      detail: `${this.count(count)} (${Math.round((count / first) * 100)} %)`,
    }));
  });

  protected count(value: number): string {
    return COUNT.format(value);
  }
}
