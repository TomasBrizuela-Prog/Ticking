import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { formatWhen } from '../../core/data/format-when';
import { Button } from '../../shared/button/button';
import { HoloStripe } from '../../shared/holo-stripe/holo-stripe';
import { Price } from '../../shared/price/price';
import { StepIndicator } from '../../shared/step-indicator/step-indicator';
import { seatLabel } from '../seat-selection/seat-label';
import { CheckoutStore } from './checkout.store';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Component({
  selector: 'app-checkout-page',
  imports: [Button, HoloStripe, Price, RouterLink, StepIndicator],
  providers: [CheckoutStore],
  templateUrl: './checkout-page.html',
  styleUrl: './checkout-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CheckoutPage implements OnInit {
  /** Route parameter. */
  readonly orderId = input.required<string>();

  protected readonly store = inject(CheckoutStore);
  private readonly router = inject(Router);
  private readonly emailField = viewChild<ElementRef<HTMLInputElement>>('emailField');

  protected readonly email = signal('');
  protected readonly emailError = signal(false);

  protected readonly when = computed(() => {
    const order = this.store.order();
    return order ? formatWhen(order.startsAt) : '';
  });

  protected readonly seats = computed(
    () =>
      this.store.order()?.seats.map((seat, index) => ({
        id: seat.seatId,
        text: seatLabel(seat, index),
        price: seat.price,
      })) ?? [],
  );

  constructor() {
    effect(() => {
      if (this.store.status() === 'approved') {
        void this.router.navigate(['/my-tickets']);
      }
    });
  }

  ngOnInit(): void {
    this.store.load(this.orderId());
  }

  protected onEmail(event: Event): void {
    this.email.set((event.target as HTMLInputElement).value.trim());
    this.emailError.set(false);
  }

  protected pay(simulateRejection = false): void {
    if (!EMAIL_PATTERN.test(this.email())) {
      this.emailError.set(true);
      this.emailField()?.nativeElement.focus();
      return;
    }
    this.store.pay(this.email(), simulateRejection);
  }
}
