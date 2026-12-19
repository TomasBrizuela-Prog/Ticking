import { formatCountdown } from '../../shared/countdown/countdown';

const HOUR = 3600;
const DAY = 24 * HOUR;

/** The time left until something: "2 días 3 h", "1:05:09" or "4:30". */
export function formatRemaining(seconds: number): string {
  if (seconds >= DAY) {
    const days = Math.floor(seconds / DAY);
    const hours = Math.floor((seconds % DAY) / HOUR);
    return `${days === 1 ? '1 día' : `${days} días`} ${hours} h`;
  }
  if (seconds >= HOUR) {
    const rest = formatCountdown(seconds % HOUR).padStart(5, '0');
    return `${Math.floor(seconds / HOUR)}:${rest}`;
  }
  return formatCountdown(seconds);
}

/** A rough duration, always in whole minutes: "1 minuto", "12 minutos". */
export function formatMinutes(seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return minutes === 1 ? '1 minuto' : `${minutes} minutos`;
}
