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
import { AuthService } from '../../core/auth/auth.service';
import { VerifyEmailNotice } from '../../core/auth/verify-email-notice';
import { formatWhen } from '../../core/data/format-when';
import { CardToken, SimulatedOutcome } from '../../core/data/models';
import { QueueAccess } from '../../core/queue/queue-access';
import { AdmissionBanner } from '../../shared/admission-banner/admission-banner';
import { Button } from '../../shared/button/button';
import { HoloStripe } from '../../shared/holo-stripe/holo-stripe';
import { Price } from '../../shared/price/price';
import { StepIndicator } from '../../shared/step-indicator/step-indicator';
import { placeLines } from '../seat-selection/seat-label';
import { CheckoutStore } from './checkout.store';
import { PaymentBrick } from './payment-brick';
import { rejectionMessage } from './rejection-message';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Component({
  selector: 'app-checkout-page',
  imports: [
    AdmissionBanner,
    Button,
    HoloStripe,
    PaymentBrick,
    Price,
    RouterLink,
    StepIndicator,
    VerifyEmailNotice,
  ],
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

  private readonly auth = inject(AuthService);
  private readonly queue = inject(QueueAccess);
  private readonly accountEmail = this.auth.user()?.email ?? '';
  protected readonly unverified = computed(() => this.auth.user()?.emailVerified === false);
  protected readonly email = signal(this.accountEmail);
  protected readonly payerEmail = this.accountEmail;
  protected readonly emailError = signal(false);

  protected readonly rejection = computed(() =>
    rejectionMessage(this.store.order()?.paymentDetail),
  );

  protected readonly when = computed(() => {
    const order = this.store.order();
    return order ? formatWhen(order.startsAt) : '';
  });

  protected readonly lines = computed(() => {
    const order = this.store.order();
    return order ? placeLines(order) : [];
  });

  constructor() {
    effect(() => {
      if (this.store.status() === 'approved') {
        // The purchase ends the turn.
        this.queue.forget(this.store.order()?.performanceId ?? '');
        void this.router.navigate(['/my-tickets']);
      }
    });
    effect(() => {
      const order = this.store.order();
      if (order && this.store.queueRefusal() === 'turnLost') {
        void this.router.navigate(['/queue', order.eventId], {
          queryParams: { performance: order.performanceId },
        });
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

  protected payWithCard(card: CardToken): void {
    if (this.checkEmail()) {
      this.store.pay({ buyerEmail: this.email(), card });
    }
  }

  protected simulate(simulatedOutcome: SimulatedOutcome = 'approved'): void {
    if (this.checkEmail()) {
      this.store.pay({ buyerEmail: this.email(), simulatedOutcome });
    }
  }

  private checkEmail(): boolean {
    if (!EMAIL_PATTERN.test(this.email())) {
      this.emailError.set(true);
      this.emailField()?.nativeElement.focus();
      return false;
    }
    return true;
  }
}
