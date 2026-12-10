import { Cents } from '../../core/data/models';

const FORMATTER = new Intl.NumberFormat('es-AR', {
  maximumFractionDigits: 0,
  useGrouping: true,
  minimumFractionDigits: 0,
});

/** Formats an amount in ARS cents the way it is written in Argentina: $92.400 */
export function formatPrice(amount: Cents): string {
  return `$${FORMATTER.format(Math.round(amount / 100))}`;
}
