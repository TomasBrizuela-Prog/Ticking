import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Settlement } from '../../core/backoffice/backoffice.models';
import { Price } from '../price/price';

/** Gross sales, TICKING's fee and the producer's net of each performance. */
@Component({
  selector: 'app-settlement-table',
  imports: [Price],
  template: `
    <section class="panel table-wrap" aria-labelledby="settlements-title">
      <h2 id="settlements-title" class="panel-title">Liquidación por función</h2>
      <table class="data-table">
        <thead>
          <tr>
            <th scope="col">Show</th>
            <th scope="col">Función</th>
            <th scope="col" class="numeric">Entradas</th>
            <th scope="col" class="numeric">Ventas brutas</th>
            <th scope="col" class="numeric">Cargo Ticking</th>
            <th scope="col" class="numeric">Neto productor</th>
          </tr>
        </thead>
        <tbody>
          @for (row of rows(); track row.performanceId) {
            <tr>
              <td>{{ row.eventName }}</td>
              <td>{{ row.performanceLabel }}</td>
              <td class="numeric">{{ row.tickets }}</td>
              <td class="numeric"><app-price [amount]="row.gross" /></td>
              <td class="numeric"><app-price [amount]="row.fee" /></td>
              <td class="numeric"><app-price [amount]="row.net" /></td>
            </tr>
          }
        </tbody>
      </table>
      <p class="muted-text">
        Antes de la comisión de Mercado Pago, que se descuenta de la cuenta del productor.
      </p>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettlementTable {
  readonly rows = input.required<Settlement[]>();
}
