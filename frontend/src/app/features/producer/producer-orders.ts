import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { PRODUCER_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { Price } from '../../shared/price/price';

@Component({
  selector: 'app-producer-orders',
  imports: [EmptyState, Price],
  template: `
    <div class="page">
      <h1 class="page-title">Órdenes de mis shows</h1>
      @if (orders(); as list) {
        @if (list.length === 0) {
          <app-empty-state
            heading="Todavía no hay órdenes"
            text="Van a aparecer acá apenas alguien compre."
          />
        } @else {
          <section class="panel table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">Orden</th>
                  <th scope="col">Show</th>
                  <th scope="col">Comprador</th>
                  <th scope="col">Fecha</th>
                  <th scope="col" class="numeric">Entradas</th>
                  <th scope="col" class="numeric">Total</th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                @for (order of list; track order.id) {
                  <tr>
                    <td>{{ order.id.slice(0, 8) }}</td>
                    <td>{{ order.eventName }}</td>
                    <td>{{ order.buyerEmail }}</td>
                    <td>{{ order.placedOn }}</td>
                    <td class="numeric">{{ order.tickets }}</td>
                    <td class="numeric"><app-price [amount]="order.total" /></td>
                    <td>
                      <span class="badge" [class.is-alert]="order.state === 'refunded'">
                        {{ order.state === 'paid' ? 'Pagada' : 'Reembolsada' }}
                      </span>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </section>
        }
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProducerOrders {
  protected readonly orders = toSignal(inject(PRODUCER_REPOSITORY).getOrders());
}
