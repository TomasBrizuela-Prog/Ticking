import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  InjectionToken,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, exhaustMap, timer } from 'rxjs';
import { formatWhen } from '../../core/data/format-when';
import {
  QueueFigures,
  QueueManagementRepository,
  QueueRow,
  QueueSettings,
} from '../../core/queue/queue-management.repository';
import { Button } from '../../shared/button/button';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { toLocalInput, toSettings } from './queue-form';

/** How often the live figures are read again. */
export const METRICS_EVERY_MS = new InjectionToken<number>('METRICS_EVERY_MS', {
  factory: () => 5000,
});

/** Queue settings and live figures, for admins and for producers about their own shows. */
@Component({
  selector: 'app-admin-queues',
  imports: [Button, EmptyState],
  templateUrl: './admin-queues.html',
  styleUrl: './admin-queues.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminQueues {
  private readonly repository = inject(QueueManagementRepository);
  private readonly destroyRef = inject(DestroyRef);

  /** The rows with what is saved: the forms start from these. */
  protected readonly rows = signal<QueueRow[] | null>(null);
  /** Read again on a timer, apart from the rows so nothing being typed is overwritten. */
  protected readonly figures = signal(new Map<string, QueueFigures | null>());
  protected readonly message = signal('');
  protected readonly failed = signal(false);

  protected readonly when = formatWhen;
  protected readonly localInput = toLocalInput;

  constructor() {
    timer(0, inject(METRICS_EVERY_MS))
      .pipe(
        exhaustMap(() =>
          this.repository.list().pipe(
            catchError(() => {
              this.failed.set(true);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((rows) => {
        this.failed.set(false);
        this.rows.update((current) => current ?? rows);
        this.figures.set(new Map(rows.map((row) => [row.settings.performanceId, row.figures])));
      });
  }

  protected save(event: Event, row: QueueRow): void {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    if (!form.reportValidity()) {
      return;
    }
    this.message.set('');
    this.repository
      .save(toSettings(row.settings, new FormData(form)))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => this.show(saved),
        error: () => this.message.set(`No pudimos guardar la fila de ${row.eventName}.`),
      });
  }

  private show(saved: QueueRow): void {
    const id = saved.settings.performanceId;
    this.rows.update((rows) => rows?.map((row) => (isOf(row.settings, id) ? saved : row)) ?? null);
    this.figures.update((figures) => new Map(figures).set(id, saved.figures));
    this.message.set(`Guardamos la fila de ${saved.eventName}.`);
  }
}

function isOf(settings: QueueSettings, performanceId: string): boolean {
  return settings.performanceId === performanceId;
}
