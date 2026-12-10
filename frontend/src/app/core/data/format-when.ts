const TIME_ZONE = 'America/Argentina/Cordoba';

const DATE_FORMAT = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: TIME_ZONE,
});

const TIME_FORMAT = new Intl.DateTimeFormat('es-AR', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: TIME_ZONE,
});

/** "Sábado 13 de marzo de 2027, 21 h" */
export function formatWhen(startsAt: string): string {
  const date = new Date(startsAt);
  const day = DATE_FORMAT.format(date).replace(',', '');
  const time = TIME_FORMAT.format(date).replace(/:00$/, '').replace(':', '.');
  return `${day.charAt(0).toUpperCase()}${day.slice(1)}, ${time} h`;
}
