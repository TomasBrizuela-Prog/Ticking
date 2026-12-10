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

const MAX_PRICES = [3_000_000, 6_000_000, 10_000_000];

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

  private readonly router = inject(Router);
  private readonly events = inject(EVENTS_REPOSITORY);

  protected readonly cities = CITIES.map((city) => city.name);
  protected readonly categories = Object.entries(CATEGORY_NAMES);
  protected readonly maxPrices = MAX_PRICES;

  protected readonly filters = computed<SearchFilters>(() => {
    const category = this.category();
    const city = this.city();
    const price = Number(this.price());
    return {
      text: this.q() || undefined,
      city: this.cities.find((name) => name === city),
      category: category && category in CATEGORY_NAMES ? (category as CategoryId) : undefined,
      from: this.from() || undefined,
      to: this.to() || undefined,
      maxPrice: price > 0 ? price : undefined,
    };
  });

  protected readonly results = rxResource({
    params: () => this.filters(),
    stream: ({ params }) => this.events.search(params),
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
      [name]: value || null,
    };
    void this.router.navigate(['/search'], { queryParams });
  }

  protected clear(): void {
    void this.router.navigate(['/search']);
  }
}
