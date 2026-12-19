import { formatWhen } from '../data/format-when';
import { QueuedPerformance } from './queue.repository';

/** A date in the middle of a sentence: "el sábado 19 de diciembre de 2026, 15.18 h". */
export function onDay(instant: string): string {
  const when = formatWhen(instant);
  return `el ${when.charAt(0).toLowerCase()}${when.slice(1)}`;
}

/** "Venta con fila virtual", with the opening time while the sale has not opened. */
export function queueNote(opensAt: string | null, now = Date.now()): string {
  const note = 'Venta con fila virtual';
  return opensAt && Date.parse(opensAt) > now ? `${note}. Abre ${onDay(opensAt)}` : note;
}

/** The note of each event with a queue, about its performance that opens first. */
export function queueNotes(queued: QueuedPerformance[], now = Date.now()): Map<string, string> {
  const soonestFirst = [...queued].sort(
    (a, b) => Date.parse(b.opensAt ?? '') - Date.parse(a.opensAt ?? '') || 0,
  );
  return new Map(soonestFirst.map((item) => [item.eventId, queueNote(item.opensAt, now)]));
}
