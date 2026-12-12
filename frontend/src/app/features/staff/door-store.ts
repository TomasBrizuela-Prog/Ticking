import { computed, inject, Injectable, signal } from '@angular/core';
import { DoorEvent, ScanOutcome, ScanResult } from '../../core/backoffice/backoffice.models';
import { DOOR_REPOSITORY } from '../../core/backoffice/backoffice.repositories';

export interface ScanRecord extends ScanResult {
  id: number;
  code: string;
  eventName: string;
  time: string;
}

export const OUTCOME_LABELS: Record<ScanOutcome, string> = {
  valid: 'Entrada válida',
  used: 'Ya se usó',
  invalid: 'No es válida',
  wrongEvent: 'Es de otro show o función',
};

/** A camera reads the same QR many times per second; it only counts once in this window. */
export const REPEAT_WINDOW_MS = 4000;

const HISTORY_LIMIT = 50;
/** A performance that started this long ago may still be letting people in. */
const STILL_ADMITTING_MS = 12 * 60 * 60 * 1000;

/** The performance being admitted now, or else the next one. */
function currentPerformance(event: DoorEvent | undefined, now = Date.now()): string {
  const performances = event?.performances ?? [];
  const current = performances.find(
    (candidate) => Date.parse(candidate.startsAt) + STILL_ADMITTING_MS > now,
  );
  return (current ?? performances.at(-1))?.id ?? '';
}

/** State of the door validator: chosen event, last result and scan history. */
@Injectable()
export class DoorStore {
  private readonly repository = inject(DOOR_REPOSITORY);

  readonly events = signal<DoorEvent[] | null>(null);
  readonly eventId = signal('');
  readonly performanceId = signal('');
  /** Of the chosen event. */
  readonly performances = computed(
    () => this.events()?.find((event) => event.id === this.eventId())?.performances ?? [],
  );
  readonly history = signal<ScanRecord[]>([]);
  readonly checking = signal(false);
  readonly failed = signal(false);
  readonly last = computed(() => this.history()[0] ?? null);

  private lastCode = '';
  private lastCodeAt = 0;
  private sequence = 0;

  load(): void {
    this.failed.set(false);
    this.repository.getAssignedEvents().subscribe({
      next: (events) => {
        this.events.set(events);
        this.eventId.set(events[0]?.id ?? '');
        this.performanceId.set(currentPerformance(events[0]));
      },
      error: () => this.failed.set(true),
    });
  }

  selectEvent(eventId: string): void {
    this.eventId.set(eventId);
    this.performanceId.set(
      currentPerformance(this.events()?.find((event) => event.id === eventId)),
    );
    this.lastCode = '';
  }

  selectPerformance(performanceId: string): void {
    this.performanceId.set(performanceId);
    this.lastCode = '';
  }

  /** A code seen by the camera. Repeated reads of the same QR are ignored. */
  scan(code: string, now = Date.now()): void {
    if (code === this.lastCode && now - this.lastCodeAt < REPEAT_WINDOW_MS) {
      this.lastCodeAt = now;
      return;
    }
    this.check(code, now);
  }

  /** Validates one code against the chosen event. */
  check(code: string, now = Date.now()): void {
    const wanted = code.trim();
    const event = this.events()?.find((candidate) => candidate.id === this.eventId());
    if (!wanted || !event || this.checking()) {
      return;
    }
    this.lastCode = wanted;
    this.lastCodeAt = now;
    this.checking.set(true);
    this.failed.set(false);
    this.repository.validate(wanted, event.id, this.performanceId() || undefined).subscribe({
      next: (result) => {
        const record = {
          ...result,
          id: ++this.sequence,
          code: wanted,
          eventName: event.name,
          time: new Date(now).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
        };
        this.history.update((list) => [record, ...list].slice(0, HISTORY_LIMIT));
        this.checking.set(false);
      },
      error: () => {
        // Not validated, so the same QR can be read again right away.
        this.lastCode = '';
        this.checking.set(false);
        this.failed.set(true);
      },
    });
  }
}
