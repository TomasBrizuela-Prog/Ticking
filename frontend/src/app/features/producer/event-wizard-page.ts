import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { EventStatus } from '../../core/backoffice/backoffice.models';
import { PRODUCER_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { GENERATED_POSTER_PALETTE } from '../../core/backoffice/mock-backoffice.data';
import { CategoryId } from '../../core/data/models';
import { Button } from '../../shared/button/button';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { Poster } from '../../shared/poster/poster';
import { Price } from '../../shared/price/price';
import { emptyDraft, EventWizard, finalPrice, MAX_FLYER_BYTES, WIZARD_STEPS } from './event-wizard';

@Component({
  selector: 'app-event-wizard-page',
  imports: [Button, EmptyState, Poster, Price, RouterLink],
  templateUrl: './event-wizard-page.html',
  styleUrl: './event-wizard-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventWizardPage {
  /** Absent when creating. */
  readonly id = input<string>();

  private readonly repository = inject(PRODUCER_REPOSITORY);
  private readonly router = inject(Router);

  protected readonly wizard = new EventWizard();
  protected readonly steps = WIZARD_STEPS;
  protected readonly palette = GENERATED_POSTER_PALETTE;
  protected readonly categories: [CategoryId, string][] = [
    ['recitales', 'Recitales'],
    ['deportes', 'Deportes'],
    ['teatro', 'Teatro'],
    ['festivales', 'Festivales'],
  ];
  protected readonly venues = toSignal(this.repository.getVenueOptions(), { initialValue: [] });
  protected readonly notFound = signal(false);
  protected readonly saving = signal(false);
  protected readonly flyerError = signal('');
  protected readonly finalPrice = finalPrice;

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => this.load(id));
    });
  }

  protected selectVenue(venueId: string): void {
    const venue = this.venues().find((candidate) => candidate.id === venueId);
    if (venue) {
      this.wizard.selectVenue(venue);
    }
  }

  protected uploadFlyer(input: HTMLInputElement): void {
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    if (!file.type.startsWith('image/') || file.size > MAX_FLYER_BYTES) {
      this.flyerError.set('Subí una imagen de hasta 2 MB.');
      input.value = '';
      return;
    }
    this.flyerError.set('');
    const reader = new FileReader();
    reader.onload = () => this.wizard.update({ flyerUrl: reader.result as string });
    reader.readAsDataURL(file);
  }

  protected save(status: EventStatus): void {
    if (this.saving() || (status === 'published' && !this.wizard.canPublish())) {
      return;
    }
    this.saving.set(true);
    this.repository.saveEvent({ ...this.wizard.draft(), status }).subscribe({
      next: () => void this.router.navigateByUrl('/producer/events'),
      error: () => this.saving.set(false),
    });
  }

  private load(id: string | undefined): void {
    if (!id) {
      this.wizard.load(emptyDraft(crypto.randomUUID()));
      return;
    }
    this.repository.getDraft(id).subscribe({
      next: (draft) => this.wizard.load(draft),
      error: () => this.notFound.set(true),
    });
  }
}
