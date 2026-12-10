import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ROLE_LABELS } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ORDERS_REPOSITORY } from '../../core/data/repositories';
import { Button } from '../../shared/button/button';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { Price } from '../../shared/price/price';

@Component({
  selector: 'app-account-page',
  imports: [Button, EmptyState, Price, RouterLink],
  template: `
    <div class="page">
      <div class="page-head">
        <h1 class="page-title">Mi cuenta</h1>
        <a appButton variant="quiet" routerLink="/my-tickets">Ver mis entradas</a>
      </div>

      @if (auth.user(); as user) {
        <section class="panel" aria-labelledby="profile-title">
          <h2 id="profile-title" class="panel-title">Perfil</h2>
          <dl class="profile">
            <div>
              <dt class="muted-text">Nombre</dt>
              <dd>{{ user.displayName }}</dd>
            </div>
            <div>
              <dt class="muted-text">Email</dt>
              <dd>{{ user.email }}</dd>
            </div>
            <div>
              <dt class="muted-text">Tipo de cuenta</dt>
              <dd>
                @for (role of user.roles; track role) {
                  <span class="badge">{{ roleLabels[role] }}</span>
                }
              </dd>
            </div>
            @if (user.organizations.length) {
              <div>
                <dt class="muted-text">Organización</dt>
                <dd>
                  @for (organization of user.organizations; track organization.id) {
                    {{ organization.name }}
                  }
                </dd>
              </div>
            }
          </dl>
        </section>
      }

      <section class="panel" aria-labelledby="orders-title">
        <h2 id="orders-title" class="panel-title">Historial de compras</h2>
        @if (purchases(); as list) {
          @if (list.length === 0) {
            <app-empty-state
              heading="Todavía no compraste entradas"
              text="Cuando compres, vas a ver acá cada orden."
            >
              <a appButton routerLink="/search">Buscar shows</a>
            </app-empty-state>
          } @else {
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th scope="col">Show</th>
                    <th scope="col">Fecha</th>
                    <th scope="col" class="numeric">Entradas</th>
                    <th scope="col" class="numeric">Total</th>
                    <th scope="col"><span class="visually-hidden">Detalle</span></th>
                  </tr>
                </thead>
                <tbody>
                  @for (purchase of list; track purchase.id) {
                    <tr>
                      <td>{{ purchase.eventName }}</td>
                      <td>{{ purchase.whenLabel }}</td>
                      <td class="numeric">{{ purchase.tickets.length }}</td>
                      <td class="numeric"><app-price [amount]="purchase.total" /></td>
                      <td><a [routerLink]="['/account/orders', purchase.id]">Ver orden</a></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        }
      </section>
    </div>
  `,
  styles: `
    .profile {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: var(--space-2);
      margin: 0;

      dd {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        margin: 0;
        overflow-wrap: anywhere;
        font-weight: 600;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountPage {
  protected readonly auth = inject(AuthService);
  protected readonly roleLabels = ROLE_LABELS;
  protected readonly purchases = toSignal(inject(ORDERS_REPOSITORY).getMyPurchases());
}
