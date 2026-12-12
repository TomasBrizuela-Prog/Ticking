/** What Mercado Pago's reasons mean for the buyer. */
const MESSAGES: Record<string, string> = {
  cc_rejected_insufficient_amount: 'La tarjeta no tiene fondos suficientes.',
  cc_rejected_bad_filled_security_code: 'El código de seguridad no es correcto.',
  cc_rejected_bad_filled_date: 'La fecha de vencimiento no es correcta.',
  cc_rejected_bad_filled_card_number: 'El número de la tarjeta no es correcto.',
  cc_rejected_bad_filled_other: 'Revisá los datos de la tarjeta.',
  cc_rejected_call_for_authorize:
    'Tu banco necesita que autorices el pago. Llamalo y probá de nuevo.',
  cc_rejected_card_disabled: 'La tarjeta está inactiva. Activala con tu banco o usá otra.',
  cc_rejected_high_risk: 'Mercado Pago no aprobó el pago por seguridad. Usá otro medio de pago.',
  cc_rejected_max_attempts: 'Llegaste al límite de intentos con esa tarjeta. Usá otra.',
  cc_rejected_duplicated_payment:
    'Ya hiciste un pago igual. Revisá Mis entradas antes de volver a pagar.',
};

const DEFAULT_MESSAGE = 'El pago fue rechazado. Probá de nuevo o usá otro medio de pago.';

export function rejectionMessage(detail: string | null | undefined): string {
  return MESSAGES[detail ?? ''] ?? DEFAULT_MESSAGE;
}
