import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ADMIN_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { EventSummary } from '../../core/data/models';
import { EVENTS_REPOSITORY } from '../../core/data/repositories';
import { Button } from '../../shared/button/button';
import { EmptyState } from '../../shared/empty-state/empty-state';

export const MAX_FEATURED = 6;

/** Which events the home carousel shows, and in what order. */
@Component({
  selector: 'app-admin-home',
  imports: [Button, EmptyState],
  templateUrl: './admin-home.html',
  styleUrl: './admin-home.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminHome {
  private readonly repository = inject(ADMIN_REPOSITORY);
  private readonly events = inject(EVENTS_REPOSITORY);

  protected readonly max = MAX_FEATURED;
  /** Null until the current picks arrive. */
  protected readonly picks = signal<EventSummary[] | null>(null);
  protected readonly text = signal('');
  protected readonly saving = signal(false);
  protected readonly message = signal('');
  protected readonly candidates = rxResource({
    params: () => this.text(),
    stream: ({ params }) => this.events.search({ text: params }),
  });

  constructor() {
    this.repository.getFeatured().subscribe({
      next: (picks) => this.picks.set(picks),
      error: () => this.message.set('No pudimos cargar la portada. Recargá la página.'),
    });
  }

  protected isPicked(eventId: string): boolean {
    return !!this.picks()?.some((event) => event.id === eventId);
  }

  protected add(event: EventSummary): void {
    this.change((picks) =>
      picks.length < MAX_FEATURED && !this.isPicked(event.id) ? [...picks, event] : picks,
    );
  }

  protected remove(eventId: string): void {
    this.change((picks) => picks.filter((event) => event.id !== eventId));
  }

  protected move(index: number, step: -1 | 1): void {
    this.change((picks) => {
      const next = [...picks];
      [next[index], next[index + step]] = [next[index + step], next[index]];
      return next;
    });
  }

  protected save(): void {
    const picks = this.picks();
    if (!picks || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.message.set('');
    this.repository.saveFeatured(picks.map((event) => event.id)).subscribe({
      next: (saved) => {
        this.picks.set(saved);
        this.saving.set(false);
        this.message.set('Guardamos la portada.');
      },
      error: () => {
        this.saving.set(false);
        this.message.set('No pudimos guardar. Puede que un show ya haya pasado.');
      },
    });
  }

  private change(next: (picks: EventSummary[]) => EventSummary[]): void {
    this.message.set('');
    this.picks.update((picks) => (picks ? next(picks) : picks));
  }
}
