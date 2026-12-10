import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ADMIN_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { CITIES } from '../../core/location/cities';
import { generateVenue } from '../../core/venue/venue-generator';
import { VenueSpec } from '../../core/venue/venue-spec';
import { Button } from '../../shared/button/button';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { Venue3dView } from '../seat-selection/scene/venue-3d-view';
import { WEBGL_AVAILABLE } from '../seat-selection/webgl-support';
import {
  buildVenueSpec,
  defaultForm,
  formFromSpec,
  VENUE_LIMITS,
  VenueForm,
  VenueKind,
} from './venue-form';

/** Parametric venue editor: change a number and the 3D model is generated again. */
@Component({
  selector: 'app-venue-editor-page',
  imports: [Button, EmptyState, RouterLink, Venue3dView],
  templateUrl: './venue-editor-page.html',
  styleUrl: './venue-editor-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VenueEditorPage {
  /** "new" or the id of an existing venue. */
  readonly venueId = input.required<string>();

  private readonly repository = inject(ADMIN_REPOSITORY);
  private readonly router = inject(Router);
  private readonly webgl = inject(WEBGL_AVAILABLE);

  protected readonly limits = VENUE_LIMITS;
  protected readonly form = signal<VenueForm | null>(null);
  protected readonly notFound = signal(false);
  protected readonly saving = signal(false);
  protected readonly saveFailed = signal(false);
  protected readonly cities = CITIES.map((city) => city.name);
  protected readonly city = signal<string>(CITIES[0].name);
  protected readonly renderFailed = signal(false);
  /** The stored spec, shown untouched until a field changes. */
  private readonly original = signal<VenueSpec | null>(null);
  private readonly edited = signal(false);
  private newId = '';

  protected readonly spec = computed<VenueSpec | null>(() => {
    const form = this.form();
    if (!form) {
      return null;
    }
    const original = this.original();
    if (original && !this.edited()) {
      return original;
    }
    return buildVenueSpec(original?.id ?? this.newId, form);
  });

  protected readonly layout = computed(() => {
    const spec = this.spec();
    return spec ? generateVenue(spec) : null;
  });

  protected readonly show3d = computed(() => this.webgl && !this.renderFailed());
  protected readonly noStatuses = new Map<string, 'available'>();
  protected readonly noPrices = new Map<string, number>();

  constructor() {
    effect(() => {
      const id = this.venueId();
      untracked(() => this.load(id));
    });
  }

  protected set(changes: Partial<VenueForm>): void {
    this.form.update((form) => (form ? { ...form, ...changes } : form));
    // Renaming keeps the stored geometry.
    if (Object.keys(changes).some((key) => key !== 'name')) {
      this.edited.set(true);
    } else if (!this.edited()) {
      const name = changes.name ?? '';
      this.original.update((spec) => (spec ? { ...spec, name } : spec));
    }
  }

  protected setKind(kind: string): void {
    const isBowl = kind === 'bowl';
    this.set({ kind: kind as VenueKind, rows: isBowl ? 6 : 10, seats: isBowl ? 60 : 16 });
  }

  protected save(): void {
    const spec = this.spec();
    if (!spec || !spec.name.trim() || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.saveFailed.set(false);
    this.repository.saveVenue({ ...spec, city: this.city() }).subscribe({
      next: () => void this.router.navigateByUrl('/admin/venues'),
      error: () => {
        this.saving.set(false);
        this.saveFailed.set(true);
      },
    });
  }

  private load(id: string): void {
    this.edited.set(false);
    if (id === 'new') {
      this.newId = `venue-${crypto.randomUUID()}`;
      this.original.set(null);
      this.form.set(defaultForm());
      return;
    }
    this.repository.getVenue(id).subscribe({
      next: (spec) => {
        this.original.set(spec);
        this.city.set(spec.city ?? this.city());
        this.form.set(formFromSpec(spec));
      },
      error: () => this.notFound.set(true),
    });
  }
}
