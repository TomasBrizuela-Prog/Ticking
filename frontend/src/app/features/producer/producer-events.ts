import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { PRODUCER_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { HasPermission } from '../../core/auth/has-permission.directive';
import { Button } from '../../shared/button/button';
import { EmptyState } from '../../shared/empty-state/empty-state';

@Component({
  selector: 'app-producer-events',
  imports: [Button, EmptyState, HasPermission, RouterLink],
  template: `
    <div class="page">
      <div class="page-head">
        <h1 class="page-title">Mis shows</h1>
        <a *hasPermission="'event:create'" appButton routerLink="/producer/events/new"
          >Crear show</a
        >
      </div>
      @if (events(); as list) {
        @if (list.length === 0) {
          <app-empty-state
            heading="Todavía no tenés shows"
            text="Creá el primero y publicalo cuando esté listo."
          />
        } @else {
          <section class="panel table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">Show</th>
                  <th scope="col">Sala</th>
                  <th scope="col">Fecha</th>
                  <th scope="col">Estado</th>
                  <th scope="col" class="numeric">Vendidas</th>
                  <th scope="col"><span class="visually-hidden">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                @for (event of list; track event.id) {
                  <tr>
                    <td>
                      <span class="senal">{{ event.name }}</span>
                    </td>
                    <td>{{ event.venueName }}</td>
                    <td>
                      {{ event.dateLabel }}
                      @if (event.performances.length > 1) {
                        <details>
                          <summary>{{ event.performances.length }} funciones</summary>
                          <ul>
                            @for (performance of event.performances; track performance.id) {
                              <li>
                                {{ performance.dateLabel }}: {{ count(performance.sold) }} de
                                {{ count(performance.capacity) }}
                              </li>
                            }
                          </ul>
                        </details>
                      }
                    </td>
                    <td>
                      <span
                        class="badge"
                        [class.is-strong]="event.status === 'published'"
                        [class.is-alert]="event.status === 'cancelled'"
                      >
                        {{ statusLabel[event.status] }}
                      </span>
                    </td>
                    <td class="numeric">
                      {{
                        event.capacity ? count(event.sold) + ' de ' + count(event.capacity) : '—'
                      }}
                    </td>
                    <td>
                      <span class="actions-row">
                        @if (event.status !== 'cancelled') {
                          <a [routerLink]="['/producer/events', event.id, 'edit']">Editar</a>
                        }
                        @if (event.status !== 'draft') {
                          <a
                            *hasPermission="'performance:manage:own'"
                            [routerLink]="['/producer/events', event.id, 'manage']"
                            >Funciones</a
                          >
                        }
                        <a [routerLink]="['/producer/events', event.id, 'staff']">Personal</a>
                        @if (event.status === 'published') {
                          <a [routerLink]="['/events', event.id]">Ver en la web</a>
                        }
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
export class ProducerEvents {
  protected readonly statusLabel = {
    draft: 'Borrador',
    published: 'Publicado',
    cancelled: 'Cancelado',
  };
  protected readonly count = (value: number) => value.toLocaleString('es-AR');
  protected readonly events = toSignal(inject(PRODUCER_REPOSITORY).getEvents());
}
