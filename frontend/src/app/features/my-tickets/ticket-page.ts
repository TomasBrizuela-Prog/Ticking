import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ORDERS_REPOSITORY } from '../../core/data/repositories';
import { Button } from '../../shared/button/button';
import { HoloStripe } from '../../shared/holo-stripe/holo-stripe';
import { Chevron } from '../../shared/icons/chevron';
import { QrCode } from './qr-code';

@Component({
  selector: 'app-ticket-page',
  imports: [Button, Chevron, HoloStripe, QrCode, RouterLink],
  templateUrl: './ticket-page.html',
  styleUrl: './ticket-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketPage {
  /** Route parameter. */
  readonly ticketId = input.required<string>();

  private readonly tickets = toSignal(inject(ORDERS_REPOSITORY).getMyTickets());
  /** Id of the ticket whose e-mail was resent, so the message does not follow to others. */
  private readonly resentId = signal<string | null>(null);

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

  protected readonly resent = computed(() => this.resentId() === this.ticketId());

  protected resend(): void {
    this.resentId.set(this.ticketId());
  }

  /** The print stylesheet leaves only the ticket, so "save as PDF" produces a clean file. */
  protected print(): void {
    window.print();
  }
}
