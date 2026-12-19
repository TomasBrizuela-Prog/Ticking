import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { CategoryId, CityName, SearchFilters } from '../../core/data/models';
import { EVENTS_REPOSITORY } from '../../core/data/repositories';
import { CITIES } from '../../core/location/cities';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { Poster } from '../../shared/poster/poster';
import { Price } from '../../shared/price/price';

const CATEGORY_NAMES: Record<CategoryId, string> = {
  recitales: 'Recitales',
  deportes: 'Deportes',
  teatro: 'Teatro',
  cine: 'Cine',
  festivales: 'Festivales',
};

/** Price ranges in cents. Each event is placed by its cheapest final price. */
const PRICE_RANGES = [
  { id: '0-30000', label: 'Hasta $30.000', maxPrice: 3_000_000 },
  { id: '30000-60000', label: '$30.000 a $60.000', minPrice: 3_000_000, maxPrice: 6_000_000 },
  { id: '60000-100000', label: '$60.000 a $100.000', minPrice: 6_000_000, maxPrice: 10_000_000 },
  { id: '100000-', label: 'Más de $100.000', minPrice: 10_000_000 },
];

/**
 * Search results (/search) and category listings (/categories/:category). The filters live in
 * the URL, so a result list can be shared and the back button works.
 */
@Component({
  selector: 'app-search-page',
  imports: [EmptyState, Poster, Price, RouterLink],
  templateUrl: './search-page.html',
  styleUrl: './search-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchPage {
  readonly q = input<string>();
  readonly city = input<string>();
  readonly category = input<string>();
  readonly from = input<string>();
  readonly to = input<string>();
  readonly price = input<string>();
  /** Page number as shown, from 1. */
  readonly page = input<string>();

  private readonly router = inject(Router);
  private readonly events = inject(EVENTS_REPOSITORY);

  protected readonly cities = CITIES.map((city) => city.name);
  protected readonly categories = Object.entries(CATEGORY_NAMES);
  protected readonly priceRanges = PRICE_RANGES;

  protected readonly filters = computed<SearchFilters>(() => {
    const category = this.category();
    const city = this.city();
    const range = PRICE_RANGES.find((candidate) => candidate.id === this.price());
    return {
      text: this.q() || undefined,
      city: this.cities.find((name) => name === city),
      category: category && category in CATEGORY_NAMES ? (category as CategoryId) : undefined,
      from: this.from() || undefined,
      to: this.to() || undefined,
      minPrice: range?.minPrice,
      maxPrice: range?.maxPrice,
    };
  });

  /** Counted from 0, as the server does. */
  protected readonly pageIndex = computed(() => Math.max(Number(this.page()) || 1, 1) - 1);

  protected readonly results = rxResource({
    params: () => ({ filters: this.filters(), page: this.pageIndex() }),
    stream: ({ params }) => this.events.search(params.filters, params.page),
  });

  protected readonly pageCount = computed(() => {
    const found = this.results.hasValue() ? this.results.value() : null;
    return found && found.size ? Math.ceil(found.total / found.size) : 0;
  });

  protected readonly heading = computed(() => {
    const { category, text } = this.filters();
    if (text) {
      return `Resultados para “${text}”`;
    }
    return category ? CATEGORY_NAMES[category] : 'Todos los shows';
  });

  protected update(name: keyof SearchFilters | 'q' | 'price', value: string): void {
    const queryParams: Record<string, string | CityName | null> = {
      q: this.q() ?? null,
      city: this.city() ?? null,
      category: this.category() ?? null,
      from: this.from() ?? null,
      to: this.to() ?? null,
      price: this.price() ?? null,
      // A new filter starts again from the first page.
      [name]: value || null,
    };
    void this.router.navigate(['/search'], { queryParams });
  }

  protected showPage(page: number): void {
    void this.router.navigate([], {
      queryParams: { page: page > 0 ? page + 1 : null },
      queryParamsHandling: 'merge',
    });
  }

  protected clear(): void {
    void this.router.navigate(['/search']);
  }
}
