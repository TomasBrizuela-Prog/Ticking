import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ORDERS_REPOSITORY } from '../../core/data/repositories';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { HoloStripe } from '../../shared/holo-stripe/holo-stripe';
import { Price } from '../../shared/price/price';

@Component({
  selector: 'app-order-detail-page',
  imports: [EmptyState, HoloStripe, Price, RouterLink],
  template: `
    <div class="page">
      <a routerLink="/account">Volver a mi cuenta</a>
      @if (purchases()) {
        @if (purchase(); as order) {
          <section class="panel" aria-labelledby="order-title">
            <h1 id="order-title" class="page-title senal">{{ order.eventName }}</h1>
            <p class="muted-text">{{ order.whenLabel }}. {{ order.venue }}</p>
            <p class="muted-text">Orden {{ order.id }}</p>

            <ul class="tickets">
              @for (ticket of order.tickets; track ticket.id) {
                <li>
                  <app-holo-stripe [vertical]="true" />
                  <span>
                    {{ ticket.sectorName
                    }}{{
                      ticket.row
                        ? ', fila ' + ticket.row + ', asiento ' + ticket.number
                        : ', entrada general'
                    }}
                  </span>
                  <a [routerLink]="['/my-tickets', ticket.id]">Ver entrada</a>
                </li>
              }
            </ul>

            <dl class="totals">
              <div>
                <dt>Entradas</dt>
                <dd><app-price [amount]="order.total - order.serviceFee" /></dd>
              </div>
              <div>
                <dt>Cargo por servicio (incluido)</dt>
                <dd><app-price [amount]="order.serviceFee" /></dd>
              </div>
              <div class="total">
                <dt>Total pagado</dt>
                <dd><app-price [amount]="order.total" /></dd>
              </div>
            </dl>
          </section>
        } @else {
          <app-empty-state
            heading="No encontramos esa orden"
            text="Revisá el historial de compras en tu cuenta."
          />
        }
      }
    </div>
  `,
  styles: `
    .tickets {
      display: flex;
      flex-direction: column;
      gap: var(--space-1);
      margin: 0;
      padding: 0;
      list-style: none;

      li {
        display: flex;
        align-items: center;
        gap: 12px;
        min-height: 44px;
        padding-right: 12px;
        overflow: hidden;
        border: 1px solid var(--color-niebla);
        border-radius: var(--radius-sm);
        font-size: var(--size-ui);

        app-holo-stripe {
          align-self: stretch;
        }

        a {
          margin-left: auto;
          white-space: nowrap;
        }
      }
    }

    .totals {
      margin: 0;

      div {
        display: flex;
        justify-content: space-between;
        gap: var(--space-2);
        font-size: var(--size-ui);
        color: var(--color-grafito);
      }

      dd {
        margin: 0;
      }

      .total {
        margin-top: var(--space-1);
        font-size: var(--size-precio);
        font-weight: 700;
        color: var(--color-tinta);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderDetailPage {
  readonly orderId = input.required<string>();

  protected readonly purchases = toSignal(inject(ORDERS_REPOSITORY).getMyPurchases());
  protected readonly purchase = computed(() =>
    this.purchases()?.find((candidate) => candidate.id === this.orderId()),
  );
}
