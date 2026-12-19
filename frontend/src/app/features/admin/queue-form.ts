import { QueueSettings } from '../../core/queue/queue-management.repository';

/** An instant as a `datetime-local` input takes it, in the browser's time zone. */
export function toLocalInput(instant: string | null): string {
  if (!instant) {
    return '';
  }
  const date = new Date(instant);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

/** The settings typed in the form of a performance. The turn is typed in minutes. */
export function toSettings(current: QueueSettings, form: FormData): QueueSettings {
  const number = (name: string) => Number(form.get(name));
  const opensAt = String(form.get('opensAt') ?? '');
  return {
    ...current,
    enabled: form.get('enabled') !== null,
    opensAt: opensAt ? new Date(opensAt).toISOString() : null,
    admissionBatch: number('admissionBatch'),
    admissionIntervalSeconds: number('admissionIntervalSeconds'),
    maxActive: number('maxActive'),
    admissionTtlSeconds: number('admissionTtlMinutes') * 60,
  };
}
