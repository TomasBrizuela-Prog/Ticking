import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { map, switchMap } from 'rxjs';
import { EventSummary, Order } from '../../core/data/models';
import { DataError, EVENTS_REPOSITORY, ORDERS_REPOSITORY } from '../../core/data/repositories';
import { createCountdown } from '../../shared/countdown/countdown';

/**
 * loading -> ready -> processing -> approved
 *                         |-> rejected -> processing (retry while the hold is valid)
 * ready or rejected -> expired when the hold runs out.
 */
export type CheckoutStatus =
  'loading' | 'ready' | 'processing' | 'rejected' | 'approved' | 'expired' | 'notFound';

@Injectable()
export class CheckoutStore {
  private readonly orders = inject(ORDERS_REPOSITORY);
  private readonly events = inject(EVENTS_REPOSITORY);
  private readonly destroyRef = inject(DestroyRef);

  private readonly state = signal<CheckoutStatus>('loading');
  readonly status = this.state.asReadonly();
  readonly order = signal<Order | null>(null);
  readonly event = signal<EventSummary | null>(null);
  /** Set when the payment could not even be attempted. */
  readonly failed = signal(false);

  readonly canPay = computed(() => this.state() === 'ready' || this.state() === 'rejected');

  private readonly deadline = computed(() =>
    this.canPay() ? (this.order()?.expiresAt ?? null) : null,
  );
  readonly countdown = createCountdown(this.deadline);

  constructor() {
    effect(() => {
      const deadline = this.deadline();
      if (this.countdown.expired() && deadline !== null && deadline <= Date.now()) {
        untracked(() => this.state.set('expired'));
      }
    });
  }

  load(orderId: string): void {
    this.orders
      .getOrder(orderId)
      .pipe(
        switchMap((order) =>
          this.events.getById(order.eventId).pipe(map((event) => ({ order, event }))),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ order, event }) => {
          this.order.set(order);
          this.event.set(event);
          this.state.set(this.statusOf(order));
        },
        error: () => this.state.set('notFound'),
      });
  }

  pay(buyerEmail: string, simulateRejection = false): void {
    const order = this.order();
    if (!order || !this.canPay()) {
      return;
    }
    this.failed.set(false);
    this.state.set('processing');
    this.orders
      .pay(order.id, { buyerEmail, simulateRejection })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.order.set(updated);
          this.state.set(updated.status === 'paid' ? 'approved' : 'rejected');
        },
        error: (error: unknown) => {
          if (error instanceof DataError && error.code === 'HOLD_EXPIRED') {
            this.state.set('expired');
          } else {
            this.failed.set(true);
            this.state.set('ready');
          }
        },
      });
  }

  private statusOf(order: Order): CheckoutStatus {
    if (order.status === 'paid') {
      return 'approved';
    }
    if (order.expiresAt <= Date.now()) {
      return 'expired';
    }
    return order.status === 'rejected' ? 'rejected' : 'ready';
  }
}
