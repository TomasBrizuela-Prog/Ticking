import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { QueueSetting } from '../../core/backoffice/backoffice.models';
import { ADMIN_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { EmptyState } from '../../shared/empty-state/empty-state';

@Component({
  selector: 'app-admin-queues',
  imports: [EmptyState],
  template: `
    <div class="page">
      <h1 class="page-title">Filas virtuales</h1>
      <p class="muted-text" role="status">{{ message() }}</p>
      @if (settings(); as list) {
        @if (list.length === 0) {
          <app-empty-state heading="No hay funciones para configurar" />
        } @else {
          <section class="panel table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">Show</th>
                  <th scope="col">Función</th>
                  <th scope="col">Fila activa</th>
                  <th scope="col">Ingresos por minuto</th>
                </tr>
              </thead>
              <tbody>
                @for (setting of list; track setting.performanceId) {
                  <tr>
                    <td>
                      <span class="senal">{{ setting.eventName }}</span>
                    </td>
                    <td>{{ setting.when }}</td>
                    <td>
                      <input
                        #enabled
                        type="checkbox"
                        [checked]="setting.enabled"
                        [attr.aria-label]="'Fila activa para ' + setting.eventName"
                        (change)="save(setting, { enabled: enabled.checked })"
                      />
                    </td>
                    <td class="field">
                      <input
                        #rate
                        type="number"
                        min="10"
                        max="5000"
                        step="10"
                        [value]="setting.admittedPerMinute"
                        [attr.aria-label]="'Ingresos por minuto para ' + setting.eventName"
                        (change)="save(setting, { admittedPerMinute: rate.valueAsNumber })"
                      />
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
  styles: `
    input[type='checkbox'] {
      width: 20px;
      height: 20px;
      accent-color: var(--color-tinta);
    }

    .field input[type='number'] {
      max-width: 140px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminQueues {
  private readonly repository = inject(ADMIN_REPOSITORY);

  protected readonly settings = signal<QueueSetting[] | null>(null);
  protected readonly message = signal('');

  constructor() {
    this.repository.getQueueSettings().subscribe((settings) => this.settings.set(settings));
  }

  protected save(setting: QueueSetting, changes: Partial<QueueSetting>): void {
    const updated = { ...setting, ...changes };
    const rate = updated.admittedPerMinute;
    if (!Number.isFinite(rate) || rate < 10 || rate > 5000) {
      this.message.set('Usá un número entre 10 y 5000.');
      return;
    }
    this.repository.saveQueueSetting(updated).subscribe((saved) => {
      this.settings.update(
        (list) =>
          list?.map((item) => (item.performanceId === saved.performanceId ? saved : item)) ?? null,
      );
      this.message.set(`Guardamos la fila de ${saved.eventName}.`);
    });
  }
}
