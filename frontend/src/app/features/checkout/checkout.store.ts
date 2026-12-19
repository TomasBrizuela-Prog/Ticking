import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { map, of, switchMap } from 'rxjs';
import { EventSummary, Order, PaymentConfig, PaymentRequest } from '../../core/data/models';
import { DataError, EVENTS_REPOSITORY, ORDERS_REPOSITORY } from '../../core/data/repositories';
import { createCountdown } from '../../shared/countdown/countdown';

/** How often a payment in process is checked. */
export const VERIFY_EVERY_MS = 5000;

/**
 * loading -> ready -> processing -> approved
 *                         |-> pending -> approved | released | refunded
 *                         |-> rejected -> processing (retry while the hold is valid)
 * ready or rejected -> expired when the hold runs out.
 */
export type CheckoutStatus =
  | 'loading'
  | 'ready'
  | 'processing'
  | 'pending'
  | 'rejected'
  | 'approved'
  | 'released'
  | 'refunded'
  | 'expired'
  | 'notFound';

function queueRefusalOf(error: unknown): 'turnLost' | 'unavailable' | null {
  const code = error instanceof DataError ? error.code : null;
  if (code === 'QUEUE_REQUIRED') {
    return 'turnLost';
  }
  return code === 'QUEUE_UNAVAILABLE' ? 'unavailable' : null;
}

@Injectable()
export class CheckoutStore {
  private readonly orders = inject(ORDERS_REPOSITORY);
  private readonly events = inject(EVENTS_REPOSITORY);
  private readonly destroyRef = inject(DestroyRef);

  private readonly state = signal<CheckoutStatus>('loading');
  readonly status = this.state.asReadonly();
  readonly order = signal<Order | null>(null);
  readonly event = signal<EventSummary | null>(null);
  readonly payments = signal<PaymentConfig | null>(null);
  /** Set when the payment could not even be attempted. */
  readonly failed = signal(false);

  /** Why the queue of the performance refused the payment. */
  readonly queueRefusal = signal<'turnLost' | 'unavailable' | null>(null);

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
    effect((onCleanup) => {
      if (this.state() === 'pending') {
        const timer = setInterval(() => this.verify(), VERIFY_EVERY_MS);
        onCleanup(() => clearInterval(timer));
      }
    });
  }

  load(orderId: string): void {
    this.orders
      .getPaymentConfig()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (config) => this.payments.set(config),
        error: () => this.payments.set({ provider: 'none' }),
      });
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
          this.event.set(event);
          this.show(order);
        },
        error: () => this.state.set('notFound'),
      });
  }

  /** A rejected order is final: trying again pays a new one for the same hold. */
  pay(payment: PaymentRequest): void {
    const order = this.order();
    if (!order || !this.canPay()) {
      return;
    }
    const retrying = this.state() === 'rejected';
    this.failed.set(false);
    this.queueRefusal.set(null);
    this.state.set('processing');
    (retrying ? this.orders.createOrder(order.holdId) : of(order))
      .pipe(
        switchMap((attempt) => {
          this.order.set(attempt);
          return this.orders.pay(attempt.id, payment);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (updated) => this.show(updated),
        error: (error: unknown) => this.recover(error),
      });
  }

  /** Asks how a payment in process is going. */
  verify(): void {
    const order = this.order();
    if (!order || this.state() !== 'pending') {
      return;
    }
    this.orders
      .verifyPayment(order.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      // Failing to ask changes nothing: the next check tries again.
      .subscribe({ next: (updated) => this.show(updated), error: () => undefined });
  }

  /** The request failed, but the backend may have got it: ask before saying anything. */
  private recover(error: unknown): void {
    if (error instanceof DataError && error.code === 'HOLD_EXPIRED') {
      this.state.set('expired');
      return;
    }
    this.queueRefusal.set(queueRefusalOf(error));
    const order = this.order();
    if (!order) {
      return;
    }
    this.orders
      .getOrder(order.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (current) => {
          this.show(current);
          this.failed.set(current.status === 'pending');
        },
        error: () => {
          this.failed.set(true);
          this.state.set('ready');
        },
      });
  }

  private show(order: Order): void {
    const wasPending = this.state() === 'pending';
    this.order.set(order);
    // Rejecting a payment that was in process also frees its seats.
    this.state.set(wasPending && order.status === 'rejected' ? 'released' : this.statusOf(order));
  }

  private statusOf(order: Order): CheckoutStatus {
    switch (order.status) {
      case 'paid':
        return 'approved';
      case 'payment_pending':
        return 'pending';
      case 'refund_pending':
      case 'refunded':
        return 'refunded';
      case 'rejected':
        return order.expiresAt <= Date.now() ? 'expired' : 'rejected';
      case 'pending':
        return order.expiresAt <= Date.now() ? 'expired' : 'ready';
    }
  }
}
