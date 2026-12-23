import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AuditAction, AuditFilters, AuditPage } from '../../core/backoffice/backoffice.models';
import { ADMIN_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { Button } from '../../shared/button/button';
import { EmptyState } from '../../shared/empty-state/empty-state';

const ACTION_LABELS: Record<AuditAction, string> = {
  ORDER_REFUNDED: 'Reembolso',
  REFUND_REQUESTED: 'Pedido de reembolso',
  PERFORMANCE_CANCELLED: 'Función cancelada',
  EVENT_CANCELLED: 'Show cancelado',
  PERFORMANCE_RESCHEDULED: 'Función reprogramada',
  ROLES_CHANGED: 'Cambio de roles',
  SELLER_CONNECTED: 'Mercado Pago conectado',
  SELLER_DISCONNECTED: 'Mercado Pago desconectado',
  SELLER_BROKEN: 'Conexión de Mercado Pago caída',
  TICKET_TRANSFERRED: 'Entrada transferida',
  OVERPAYMENT_DETECTED: 'Cobro de más, a reembolsar',
  PAYMENT_PARTIALLY_REFUNDED: 'Reembolso parcial en Mercado Pago',
  ORDER_STUCK: 'Orden detenida',
};

const WHEN = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'America/Argentina/Buenos_Aires',
});

/** Who did what and when. */
@Component({
  selector: 'app-admin-audit',
  imports: [Button, EmptyState],
  template: `
    <div class="page">
      <h1 class="page-title">Auditoría</h1>
      <form class="panel fields" aria-label="Filtros" (submit)="filter($event)">
        <label class="field">
          Acción
          <select #action>
            <option value="">Todas</option>
            @for (option of actions; track option[0]) {
              <option [value]="option[0]">{{ option[1] }}</option>
            }
          </select>
        </label>
        <label class="field">
          Email de quien lo hizo
          <input #actor type="email" />
        </label>
        <label class="field">
          Desde
          <input #from type="date" />
        </label>
        <label class="field">
          Hasta
          <input #to type="date" />
        </label>
        <button appButton type="submit">Filtrar</button>
      </form>

      @if (failed()) {
        <p class="form-error" role="alert">No pudimos leer la auditoría. Revisá los filtros.</p>
      }
      @if (result(); as result) {
        @if (result.items.length === 0) {
          <app-empty-state heading="No hay registros con esos filtros" />
        } @else {
          <section class="panel table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">Cuándo</th>
                  <th scope="col">Quién</th>
                  <th scope="col">Qué</th>
                  <th scope="col">Sobre</th>
                  <th scope="col">Detalle</th>
                </tr>
              </thead>
              <tbody>
                @for (entry of result.items; track entry.id) {
                  <tr>
                    <td>{{ when(entry.occurredAt) }}</td>
                    <td>{{ entry.actorEmail ?? 'El sistema' }}</td>
                    <td>{{ labels[entry.action] }}</td>
                    <td>{{ entry.subjectType }} {{ entry.subjectId.slice(0, 8) }}</td>
                    <td>{{ entry.detail }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </section>
          <nav class="actions-row" aria-label="Páginas">
            <button
              type="button"
              class="link-button"
              [disabled]="result.page === 0"
              (click)="load(result.page - 1)"
            >
              Anterior
            </button>
            <span class="muted-text">Página {{ result.page + 1 }} de {{ pages() }}</span>
            <button
              type="button"
              class="link-button"
              [disabled]="result.page + 1 >= pages()"
              (click)="load(result.page + 1)"
            >
              Siguiente
            </button>
          </nav>
        }
      } @else if (!failed()) {
        <p role="status">Cargando…</p>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminAudit {
  private readonly repository = inject(ADMIN_REPOSITORY);
  private filters: AuditFilters = {};

  protected readonly labels = ACTION_LABELS;
  protected readonly actions = Object.entries(ACTION_LABELS);
  protected readonly result = signal<AuditPage | null>(null);
  protected readonly failed = signal(false);
  protected readonly pages = computed(() => {
    const result = this.result();
    return result ? Math.max(1, Math.ceil(result.total / result.size)) : 1;
  });

  constructor() {
    this.load(0);
  }

  protected when(instant: string): string {
    return WHEN.format(new Date(instant));
  }

  protected filter(event: Event): void {
    event.preventDefault();
    const fields = (event.target as HTMLFormElement).querySelectorAll<HTMLInputElement>(
      'select, input',
    );
    const [action, actor, from, to] = Array.from(fields, (field) => field.value);
    this.filters = { action: action as AuditAction | '', actor, from, to };
    this.load(0);
  }

  protected load(page: number): void {
    this.failed.set(false);
    this.repository.getAudit(this.filters, page).subscribe({
      next: (result) => this.result.set(result),
      error: () => this.failed.set(true),
    });
  }
}
