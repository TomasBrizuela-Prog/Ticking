import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  DOCUMENT,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CardToken } from '../../core/data/models';
import { BrickController, BrickFormData, MERCADO_PAGO_BRICKS } from './mercado-pago-sdk';

const CONTAINER_ID = 'payment-brick';

/** Which design token gives each of the Brick's colors. */
const BRICK_COLORS: Record<string, string> = {
  baseColor: '--color-tinta',
  textPrimaryColor: '--color-tinta',
  textSecondaryColor: '--color-grafito',
  formBackgroundColor: '--color-yeso',
  inputBackgroundColor: '--color-yeso',
  errorColor: '--color-alerta',
};

/**
 * Mercado Pago's card form. The card never touches TICKING: they turn it into a one-time token.
 */
@Component({
  selector: 'app-payment-brick',
  template: `
    @if (failed()) {
      <p class="error" role="alert">
        No pudimos cargar el formulario de Mercado Pago. Recargá la página para probar de nuevo.
      </p>
    } @else if (!ready()) {
      <p role="status">Cargando el formulario de pago…</p>
    }
    <div id="payment-brick"></div>
  `,
  styles: `
    .error {
      color: var(--color-alerta);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentBrick {
  readonly publicKey = input.required<string>();
  /** In pesos, as the backend calculated it. */
  readonly amount = input.required<number>();
  readonly payerEmail = input('');
  readonly submitted = output<CardToken>();

  private readonly bricks = inject(MERCADO_PAGO_BRICKS);
  private readonly document = inject(DOCUMENT);
  private controller: BrickController | null = null;
  private destroyed = false;

  protected readonly ready = signal(false);
  protected readonly failed = signal(false);

  constructor() {
    afterNextRender(() => void this.render());
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.controller?.unmount();
    });
  }

  private async render(): Promise<void> {
    const email = this.payerEmail();
    try {
      const builder = await this.bricks(this.publicKey());
      if (this.destroyed) {
        return;
      }
      const controller = await builder.create('payment', CONTAINER_ID, {
        initialization: { amount: this.amount(), payer: email ? { email } : undefined },
        customization: {
          // A single installment: the price shown is the price paid.
          paymentMethods: { creditCard: 'all', debitCard: 'all', maxInstallments: 1 },
          visual: { style: { customVariables: this.colors() } },
        },
        callbacks: {
          onReady: () => this.ready.set(true),
          onSubmit: ({ formData }) => this.submit(formData),
          onError: () => undefined,
        },
      });
      if (this.destroyed) {
        controller.unmount();
      } else {
        this.controller = controller;
      }
    } catch {
      this.failed.set(true);
    }
  }

  private submit(data: BrickFormData): Promise<void> {
    this.submitted.emit({
      token: data.token,
      paymentMethodId: data.payment_method_id,
      issuerId: data.issuer_id,
      identificationType: data.payer?.identification?.type,
      identificationNumber: data.payer?.identification?.number,
    });
    return Promise.resolve();
  }

  private colors(): Record<string, string> {
    const styles = getComputedStyle(this.document.documentElement);
    return Object.fromEntries(
      Object.entries(BRICK_COLORS).map(([name, token]) => [
        name,
        styles.getPropertyValue(token).trim(),
      ]),
    );
  }
}
