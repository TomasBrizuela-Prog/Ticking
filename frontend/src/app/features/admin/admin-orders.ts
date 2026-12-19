import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BackofficeOrder, ORDER_STATE_LABELS } from '../../core/backoffice/backoffice.models';
import { ADMIN_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { HasPermission } from '../../core/auth/has-permission.directive';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { Price } from '../../shared/price/price';
import { SettlementTable } from '../../shared/settlements/settlement-table';

@Component({
  selector: 'app-admin-orders',
  imports: [EmptyState, HasPermission, Price, SettlementTable],
  template: `
    <div class="page">
      <h1 class="page-title">Todas las órdenes</h1>
      <p class="muted-text" role="status">{{ message() }}</p>
      @if (settlements()?.length) {
        <app-settlement-table [rows]="settlements()!" />
      }
      @if (orders(); as list) {
        @if (list.length === 0) {
          <app-empty-state heading="Todavía no hay órdenes" />
        } @else {
          <section class="panel table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">Orden</th>
                  <th scope="col">Show</th>
                  <th scope="col">Comprador</th>
                  <th scope="col">Fecha</th>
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
                      <ng-container *hasPermission="'order:refund'">
                        @if (order.state === 'paid') {
                          @if (confirming() === order.id) {
                            <span class="actions-row">
                              <button type="button" class="link-button" (click)="refund(order)">
                                Confirmar
                              </button>
                              <button
                                type="button"
                                class="link-button"
                                (click)="confirming.set('')"
                              >
                                Cancelar
                              </button>
                            </span>
                          } @else {
                            <button
                              type="button"
                              class="link-button"
                              (click)="confirming.set(order.id)"
                            >
                              Reembolsar
                            </button>
                          }
                        }
                      </ng-container>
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
export class AdminOrders {
  protected readonly stateLabel = ORDER_STATE_LABELS;
  private readonly repository = inject(ADMIN_REPOSITORY);

  protected readonly orders = signal<BackofficeOrder[] | null>(null);
  /** Order waiting for the refund to be confirmed. */
  protected readonly confirming = signal('');
  protected readonly message = signal('');
  protected readonly settlements = toSignal(this.repository.getSettlements());

  constructor() {
    this.repository.getOrders().subscribe((orders) => this.orders.set(orders));
  }

  protected refund(order: BackofficeOrder): void {
    this.confirming.set('');
    this.repository.refund(order.id).subscribe({
      next: (refunded) => {
        this.orders.update(
          (list) => list?.map((item) => (item.id === refunded.id ? refunded : item)) ?? null,
        );
        const order = refunded.id.slice(0, 8);
        this.message.set(
          refunded.state === 'refund_pending'
            ? `Anulamos las entradas de la orden ${order}. El reembolso está en curso.`
            : `Reembolsamos la orden ${order}.`,
        );
      },
      error: () =>
        this.message.set('No pudimos reembolsarla. Si ya usaron alguna entrada, no se puede.'),
    });
  }
}
