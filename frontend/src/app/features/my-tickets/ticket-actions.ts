import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, of, switchMap } from 'rxjs';
import { Order, Ticket } from '../../core/data/models';
import { ORDERS_REPOSITORY } from '../../core/data/repositories';
import { Button } from '../../shared/button/button';

const DEADLINE = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'long',
  timeZone: 'America/Argentina/Buenos_Aires',
});

/** What the owner can do with a ticket besides showing it: pass it on or ask for the money. */
@Component({
  selector: 'app-ticket-actions',
  imports: [Button],
  template: `
    <p role="status">{{ message() }}</p>

    @if (canTransfer()) {
      <section class="hoja" aria-labelledby="transfer-title">
        <h2 id="transfer-title">Pasar esta entrada</h2>
        @if (ticket().pendingTransferTo; as recipient) {
          <p>
            Esperando que {{ recipient }} cree su cuenta. Mientras tanto, la entrada sigue siendo
            tuya.
          </p>
          <button appButton variant="quiet" type="button" [disabled]="working()" (click)="cancel()">
            Cancelar la transferencia
          </button>
        } @else {
          <form (submit)="transfer($event, email.value)">
            <label for="transfer-email">Email de quien la va a usar</label>
            <input #email id="transfer-email" type="email" required autocomplete="off" />
            <p>Tu código QR deja de funcionar y esa persona recibe uno nuevo.</p>
            <button appButton variant="quiet" type="submit" [disabled]="working()">
              Transferir
            </button>
          </form>
        }
      </section>
    }

    @if (refundDeadline(); as deadline) {
      <section class="hoja" aria-labelledby="refund-title">
        <h2 id="refund-title">La función cambió de fecha</h2>
        <p>
          Tus entradas siguen valiendo. Si no podés ir, pedí el reembolso de toda la compra hasta el
          {{ deadline }}.
        </p>
        @if (confirming()) {
          <p>Se anulan todas las entradas de esta compra.</p>
          <button appButton type="button" [disabled]="working()" (click)="refund()">
            Sí, pedir el reembolso
          </button>
          <button appButton variant="quiet" type="button" (click)="confirming.set(false)">
            No
          </button>
        } @else {
          <button appButton variant="quiet" type="button" (click)="confirming.set(true)">
            Pedir reembolso
          </button>
        }
      </section>
    }
  `,
  styleUrl: './ticket-actions.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketActions {
  readonly ticket = input.required<Ticket>();
  /** The ticket changed: the list has to be read again. */
  readonly changed = output<void>();

  private readonly orders = inject(ORDERS_REPOSITORY);

  protected readonly working = signal(false);
  protected readonly confirming = linkedSignal({
    source: () => this.ticket().id,
    computation: () => false,
  });
  protected readonly message = linkedSignal({
    source: () => this.ticket().id,
    computation: () => '',
  });

  private readonly order = toSignal(
    toObservable(this.ticket).pipe(
      switchMap((ticket) =>
        // Whoever received a ticket cannot read the order of the person who bought it.
        this.orders.getOrder(ticket.orderId).pipe(catchError(() => of<Order | null>(null))),
      ),
    ),
    { initialValue: null },
  );

  protected canTransfer(): boolean {
    const ticket = this.ticket();
    return !ticket.used && !ticket.cancelled && Date.parse(ticket.startsAt) > Date.now();
  }

  protected refundDeadline(): string | null {
    const order = this.order();
    const open = order?.id === this.ticket().orderId ? order.refundableUntil : null;
    return open && !this.ticket().cancelled && Date.parse(open) > Date.now()
      ? DEADLINE.format(new Date(open))
      : null;
  }

  protected transfer(event: Event, email: string): void {
    event.preventDefault();
    const address = email.trim();
    if (!address || this.working()) {
      return;
    }
    this.working.set(true);
    this.orders.transferTicket(this.ticket().id, address).subscribe({
      next: (outcome) =>
        this.finish(
          outcome === 'completed'
            ? `Le pasamos la entrada a ${address}.`
            : `Le mandamos una invitación a ${address}.`,
        ),
      error: () =>
        this.fail(
          'No pudimos transferirla. Revisá que el email sea de otra persona y que su cuenta esté verificada.',
        ),
    });
  }

  protected cancel(): void {
    this.working.set(true);
    this.orders.cancelTransfer(this.ticket().id).subscribe({
      next: () => this.finish('Cancelaste la transferencia.'),
      error: () => this.fail('No pudimos cancelarla. Probá de nuevo.'),
    });
  }

  protected refund(): void {
    this.working.set(true);
    this.orders.requestRefund(this.ticket().orderId).subscribe({
      next: () => this.finish('Pedimos el reembolso. Te avisamos por email cuando esté hecho.'),
      error: () => this.fail('No pudimos pedir el reembolso. Puede que el plazo haya terminado.'),
    });
  }

  private finish(message: string): void {
    this.working.set(false);
    this.confirming.set(false);
    this.message.set(message);
    this.changed.emit();
  }

  private fail(message: string): void {
    this.working.set(false);
    this.message.set(message);
  }
}
