import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { HasPermission } from '../../core/auth/has-permission.directive';
import { BackofficeOrder, ORDER_STATE_LABELS } from '../../core/backoffice/backoffice.models';
import { PRODUCER_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { Price } from '../../shared/price/price';
import { SettlementTable } from '../../shared/settlements/settlement-table';

@Component({
  selector: 'app-producer-orders',
  imports: [EmptyState, HasPermission, Price, SettlementTable],
  template: `
    <div class="page">
      <h1 class="page-title">Órdenes de mis shows</h1>
      @if (message()) {
        <p class="notice" role="status">{{ message() }}</p>
      }
      @if (settlements()?.length) {
        <app-settlement-table [rows]="settlements()!" />
      }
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
                  <th scope="col"><span class="visually-hidden">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                @for (order of list; track order.id) {
                  <tr>
                    <td>
                      {{ order.id.slice(0, 8) }}
                      @if (order.paymentId) {
                        <br /><span class="muted-text">Pago {{ order.paymentId }}</span>
                      }
                    </td>
                    <td>
                      {{ order.eventName }}<br />
                      <span class="muted-text">{{ order.performanceLabel }}</span><br />
                      <span class="muted-text">{{ order.places }}</span>
                    </td>
                    <td>{{ order.buyerEmail }}</td>
                    <td>{{ order.placedOn }}</td>
                    <td class="numeric">{{ order.tickets }}</td>
                    <td class="numeric">
                      <app-price [amount]="order.total" />
                      <span class="muted-text"
                        >Cargo <app-price [amount]="order.serviceFee"
                      /></span>
                    </td>
                    <td>
                      <span class="badge" [class.is-alert]="order.state !== 'paid'">
                        {{ stateLabel[order.state] }}
                      </span>
                    </td>
                    <td>
                      @if (order.state === 'paid') {
                        <button
                          *hasPermission="'order:resend:own'"
                          type="button"
                          class="link-button"
                          (click)="resend(order)"
                        >
                          Reenviar entradas
                        </button>
                      }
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
  protected readonly stateLabel = ORDER_STATE_LABELS;
  private readonly repository = inject(PRODUCER_REPOSITORY);
  protected readonly orders = toSignal(this.repository.getOrders());
  protected readonly message = signal('');
  protected readonly settlements = toSignal(this.repository.getSettlements());

  protected resend(order: BackofficeOrder): void {
    this.repository.resendTickets(order.id).subscribe({
      next: () => this.message.set(`Reenviamos las entradas a ${order.buyerEmail}.`),
      error: () => this.message.set('No pudimos reenviarlas. Probá de nuevo en un minuto.'),
    });
  }
}
