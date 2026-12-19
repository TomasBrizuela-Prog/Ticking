import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ADMIN_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { Button } from '../../shared/button/button';
import { EmptyState } from '../../shared/empty-state/empty-state';

const KIND_LABELS = {
  bowl: 'Estadio',
  stadium: 'Estadio 3D',
  theatre: 'Teatro',
  cinema: 'Cine',
  standing: 'Predio sin asientos',
};

@Component({
  selector: 'app-admin-venues',
  imports: [Button, EmptyState, RouterLink],
  template: `
    <div class="page">
      <div class="page-head">
        <h1 class="page-title">Salas</h1>
        <a appButton routerLink="/admin/venues/new">Nueva sala</a>
      </div>
      @if (venues(); as list) {
        @if (list.length === 0) {
          <app-empty-state heading="No hay salas" text="Creá la primera con el editor." />
        } @else {
          <section class="panel table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">Sala</th>
                  <th scope="col">Tipo</th>
                  <th scope="col" class="numeric">Capacidad</th>
                  <th scope="col"><span class="visually-hidden">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                @for (venue of list; track venue.id) {
                  <tr>
                    <td>
                      <span class="senal">{{ venue.name }}</span>
                    </td>
                    <td>{{ kinds[venue.kind] }}</td>
                    <td class="numeric">{{ venue.capacity.toLocaleString('es-AR') }}</td>
                    <td><a [routerLink]="['/admin/venues', venue.id]">Editar</a></td>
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
export class AdminVenues {
  protected readonly kinds = KIND_LABELS;
  protected readonly venues = toSignal(inject(ADMIN_REPOSITORY).getVenues());
}
