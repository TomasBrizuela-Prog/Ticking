import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ORDERS_REPOSITORY } from '../../core/data/repositories';
import { switchMap } from 'rxjs';
import { Button } from '../../shared/button/button';
import { HoloStripe } from '../../shared/holo-stripe/holo-stripe';
import { Chevron } from '../../shared/icons/chevron';
import { QrCode } from './qr-code';
import { TicketActions } from './ticket-actions';

@Component({
  selector: 'app-ticket-page',
  imports: [Button, Chevron, HoloStripe, QrCode, RouterLink, TicketActions],
  templateUrl: './ticket-page.html',
  styleUrl: './ticket-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketPage {
  /** Route parameter. */
  readonly ticketId = input.required<string>();

  private readonly orders = inject(ORDERS_REPOSITORY);
  /** Bumped to read the tickets again. */
  protected readonly reload = signal(0);
  private readonly tickets = toSignal(
    toObservable(this.reload).pipe(switchMap(() => this.orders.getMyTickets())),
  );
  /** The result of the last resend, tied to a ticket so it does not follow to others. */
  private readonly resendResult = signal<{ ticketId: string; sent: boolean } | null>(null);
  protected readonly sending = signal(false);

  protected readonly loading = computed(() => !this.tickets());
  protected readonly ticket = computed(() =>
    this.tickets()?.find((candidate) => candidate.id === this.ticketId()),
  );

  /** The tickets bought together, to move between them. */
  private readonly siblings = computed(() => {
    const orderId = this.ticket()?.orderId;
    return this.tickets()?.filter((candidate) => candidate.orderId === orderId) ?? [];
  });

  protected readonly position = computed(() => {
    const siblings = this.siblings();
    const index = siblings.findIndex((candidate) => candidate.id === this.ticketId());
    return {
      number: index + 1,
      count: siblings.length,
      previousId: siblings[index - 1]?.id,
      nextId: siblings[index + 1]?.id,
    };
  });

  /** "Bad Bunny: World Tour" is shown on two lines. */
  protected readonly titleLines = computed(() => this.ticket()?.eventName.split(': ') ?? []);

  protected readonly resendMessage = computed(() => {
    const result = this.resendResult();
    if (!result || result.ticketId !== this.ticketId()) {
      return '';
    }
    return result.sent
      ? `Te reenviamos las entradas a ${this.ticket()?.buyerEmail}.`
      : 'No pudimos reenviarlas. Probá de nuevo en un minuto.';
  });

  protected resend(): void {
    const ticket = this.ticket();
    if (!ticket || this.sending()) {
      return;
    }
    this.sending.set(true);
    const finish = (sent: boolean) => {
      this.resendResult.set({ ticketId: ticket.id, sent });
      this.sending.set(false);
    };
    this.orders.resendTickets(ticket.orderId).subscribe({
      next: () => finish(true),
      error: () => finish(false),
    });
  }

  /** The print stylesheet leaves only the ticket, so "save as PDF" produces a clean file. */
  protected print(): void {
    window.print();
  }
}
