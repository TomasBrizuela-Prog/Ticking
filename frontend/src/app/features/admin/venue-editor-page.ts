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
import { VENUES_REPOSITORY } from '../../core/data/repositories';
import { CITIES } from '../../core/location/cities';
import { generateVenue } from '../../core/venue/venue-generator';
import { VenueSpec } from '../../core/venue/venue-spec';
import { Button } from '../../shared/button/button';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { NightVenueView } from '../seat-selection/scene/night/night-venue-view';
import { Venue3dView } from '../seat-selection/scene/venue-3d-view';
import { SectorSummary } from '../seat-selection/sector-summaries';
import { WEBGL_AVAILABLE } from '../seat-selection/webgl-support';

/** Venues whose geometry is already loaded. A new venue starts from one of them. */
export const VENUE_MODELS = [
  { id: 'monumental', label: 'Estadio Monumental (modelo 3D)' },
  { id: 'kempes', label: 'Estadio genérico (modelo simple)' },
  { id: 'gran-rex', label: 'Teatro (modelo Gran Rex)' },
  { id: 'cinema-room-1', label: 'Cine (modelo Sala 1)' },
] as const;

/**
 * A venue is a name, a city and a model that was prepared beforehand: the admin never draws
 * the geometry.
 */
@Component({
  selector: 'app-venue-editor-page',
  imports: [Button, EmptyState, NightVenueView, RouterLink, Venue3dView],
  templateUrl: './venue-editor-page.html',
  styleUrl: './venue-editor-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VenueEditorPage {
  /** "new" or the id of an existing venue. */
  readonly venueId = input.required<string>();

  private readonly repository = inject(ADMIN_REPOSITORY);
  private readonly models = inject(VENUES_REPOSITORY);
  private readonly router = inject(Router);
  private readonly webgl = inject(WEBGL_AVAILABLE);

  protected readonly venueModels = VENUE_MODELS;
  protected readonly cities = CITIES.map((city) => city.name);
  protected readonly isNew = computed(() => this.venueId() === 'new');
  protected readonly name = signal('');
  protected readonly city = signal<string>(CITIES[0].name);
  protected readonly model = signal<string>(VENUE_MODELS[0].id);
  protected readonly notFound = signal(false);
  protected readonly saving = signal(false);
  protected readonly saveFailed = signal(false);
  protected readonly renderFailed = signal(false);
  /** Geometry of the chosen model, or of the venue being edited. */
  private readonly geometry = signal<VenueSpec | null>(null);
  private id = '';

  protected readonly layout = computed(() => {
    const geometry = this.geometry();
    return geometry ? generateVenue(geometry) : null;
  });

  protected readonly capacity = computed(() => {
    const layout = this.layout();
    if (!layout) {
      return 0;
    }
    return layout.sectors
      .filter((sector) => sector.standing)
      .reduce((total, sector) => total + sector.capacity, layout.seats.length);
  });

  protected readonly show3d = computed(() => this.webgl && !this.renderFailed());
  protected readonly noStatuses = new Map<string, 'available'>();
  protected readonly noPrices = new Map<string, number>();
  protected readonly noSummaries: SectorSummary[] = [];

  constructor() {
    effect(() => {
      const id = this.venueId();
      untracked(() => this.load(id));
    });
  }

  protected selectModel(modelId: string): void {
    this.model.set(modelId);
    this.models.getSpec(modelId).subscribe({
      next: (spec) => {
        // A slower answer for a model that is no longer selected is ignored.
        if (this.model() === modelId) {
          this.geometry.set(spec);
        }
      },
      error: () => this.notFound.set(true),
    });
  }

  protected save(): void {
    const geometry = this.geometry();
    const name = this.name().trim();
    if (!geometry || !name || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.saveFailed.set(false);
    this.repository.saveVenue({ ...geometry, id: this.id, name, city: this.city() }).subscribe({
      next: () => void this.router.navigateByUrl('/admin/venues'),
      error: () => {
        this.saving.set(false);
        this.saveFailed.set(true);
      },
    });
  }

  private load(id: string): void {
    if (id === 'new') {
      this.id = `venue-${crypto.randomUUID()}`;
      this.selectModel(this.model());
      return;
    }
    this.id = id;
    this.repository.getVenue(id).subscribe({
      next: (spec) => {
        this.geometry.set(spec);
        this.name.set(spec.name);
        this.city.set(spec.city ?? this.city());
      },
      error: () => this.notFound.set(true),
    });
  }
}
