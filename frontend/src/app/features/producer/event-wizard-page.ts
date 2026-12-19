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
import { forkJoin } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import {
  EventLocks,
  EventStatus,
  Performance,
  ProducerEvent,
} from '../../core/backoffice/backoffice.models';
import { PRODUCER_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { GENERATED_POSTER_PALETTE } from '../../core/data/generated-poster';
import { ORGANIZATIONS_REPOSITORY } from '../../core/backoffice/organizations.repository';
import { CategoryId } from '../../core/data/models';
import { Button } from '../../shared/button/button';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { Poster } from '../../shared/poster/poster';
import { Price } from '../../shared/price/price';
import {
  DEFAULT_PURCHASE_LIMIT,
  emptyDraft,
  EventWizard,
  finalPrice,
  MAX_FLYER_BYTES,
  MAX_PURCHASE_LIMIT,
  venueClock,
  WIZARD_STEPS,
} from './event-wizard';

const NO_LOCKS: EventLocks = { venue: false, zoneIds: [], performanceIds: [] };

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
  private readonly auth = inject(AuthService);
  private readonly organizationsRepository = inject(ORGANIZATIONS_REPOSITORY);

  /** Organizations a new event can belong to: all of them for an admin. */
  protected readonly organizations = signal<{ id: string; name: string }[]>([]);
  protected readonly saveError = signal('');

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
  protected readonly uploading = signal(false);
  protected readonly finalPrice = finalPrice;
  protected readonly maxPurchaseLimit = MAX_PURCHASE_LIMIT;
  /** What already has buyers, so it cannot change. */
  protected readonly locks = signal(NO_LOCKS);
  protected readonly soldPerformances = signal<ReadonlySet<Performance>>(new Set());

  constructor() {
    if (this.auth.has('user:manage')) {
      this.organizationsRepository.list().subscribe((list) => this.organizations.set(list));
    } else {
      this.organizations.set(this.auth.user()?.organizations ?? []);
    }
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

  protected setPurchaseLimit(limit: number): void {
    const valid = Number.isInteger(limit) && limit >= 1 && limit <= MAX_PURCHASE_LIMIT;
    this.wizard.update({ purchaseLimit: valid ? limit : DEFAULT_PURCHASE_LIMIT });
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
    this.uploading.set(true);
    this.repository.uploadFlyer(file).subscribe({
      next: ({ url }) => {
        this.wizard.update({ flyerUrl: url });
        this.uploading.set(false);
        input.value = '';
      },
      error: () => {
        this.uploading.set(false);
        this.flyerError.set('No pudimos subir la imagen. Usá un JPG, PNG o WebP de hasta 2 MB.');
        input.value = '';
      },
    });
  }

  protected setMinimumAge(age: number): void {
    const valid = Number.isInteger(age) && age >= 0 && age <= 99;
    this.wizard.update({ minimumAge: valid ? age : null });
  }

  protected save(status: EventStatus): void {
    if (this.saving() || (status === 'published' && !this.wizard.canPublish())) {
      return;
    }
    this.saving.set(true);
    this.saveError.set('');
    const draft = this.wizard.draft();
    const organizationId =
      draft.organizationId ?? (this.id() ? undefined : this.organizations()[0]?.id);
    this.repository.saveEvent({ ...draft, organizationId, status }).subscribe({
      next: () => void this.router.navigateByUrl('/producer/events'),
      error: () => {
        this.saving.set(false);
        this.saveError.set(
          this.id() || organizationId
            ? 'No pudimos guardar el show. Revisá los datos y probá de nuevo.'
            : 'Necesitás pertenecer a una productora para crear shows.',
        );
      },
    });
  }

  private load(id: string | undefined): void {
    this.locks.set(NO_LOCKS);
    this.soldPerformances.set(new Set());
    if (!id) {
      this.wizard.load(emptyDraft(crypto.randomUUID()));
      return;
    }
    forkJoin({
      draft: this.repository.getDraft(id),
      locks: this.repository.getLocks(id),
      events: this.repository.getEvents(),
    }).subscribe({
      next: ({ draft, locks, events }) => {
        this.wizard.load(draft);
        this.locks.set(locks);
        this.markSold(
          locks,
          events.find((event) => event.id === id),
        );
      },
      error: () => this.notFound.set(true),
    });
  }

  private markSold(locks: EventLocks, event: ProducerEvent | undefined): void {
    const sold = new Set(
      event?.schedule
        .filter((item) => locks.performanceIds.includes(item.id))
        .map((item) => venueClock(item.startsAt)),
    );
    this.soldPerformances.set(
      new Set(
        this.wizard.draft().performances.filter((item) => sold.has(`${item.date} ${item.time}`)),
      ),
    );
  }
}
