import { DOCUMENT, inject, InjectionToken } from '@angular/core';

/** The parts of Mercado Pago's browser SDK the checkout uses. */
export interface BrickFormData {
  token: string;
  payment_method_id: string;
  issuer_id?: string;
  payer?: { identification?: { type?: string; number?: string } };
}

export interface BrickSettings {
  initialization: { amount: number; payer?: { email: string } };
  customization: {
    paymentMethods: { creditCard: 'all'; debitCard: 'all'; maxInstallments: number };
    visual: { style: { customVariables: Record<string, string> } };
  };
  callbacks: {
    onReady: () => void;
    onSubmit: (data: { formData: BrickFormData }) => Promise<void>;
    onError: (error: unknown) => void;
  };
}

export interface BrickController {
  unmount(): void;
}

export interface BricksBuilder {
  create(brick: 'payment', containerId: string, settings: BrickSettings): Promise<BrickController>;
}

interface MercadoPagoWindow extends Window {
  MercadoPago?: new (publicKey: string, options: { locale: string }) => { bricks(): BricksBuilder };
}

const SDK_URL = 'https://sdk.mercadopago.com/js/v2';

/** Loads their script the first time it is needed. */
export const MERCADO_PAGO_BRICKS = new InjectionToken<
  (publicKey: string) => Promise<BricksBuilder>
>('MercadoPagoBricks', {
  providedIn: 'root',
  factory: () => {
    const document = inject(DOCUMENT);
    let loading: Promise<void> | null = null;

    const load = () =>
      new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = SDK_URL;
        script.onload = () => resolve();
        script.onerror = () => {
          script.remove();
          loading = null;
          reject(new Error('The Mercado Pago SDK could not be loaded.'));
        };
        document.head.append(script);
      });

    return async (publicKey: string) => {
      await (loading ??= load());
      const Sdk = (document.defaultView as MercadoPagoWindow).MercadoPago!;
      return new Sdk(publicKey, { locale: 'es-AR' }).bricks();
    };
  },
});
