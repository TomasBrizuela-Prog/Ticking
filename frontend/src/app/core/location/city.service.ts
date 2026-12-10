import { computed, inject, Injectable, InjectionToken, signal } from '@angular/core';
import { CityName } from '../data/models';
import { CITIES, DEFAULT_CITY, nearestCity } from './cities';

export type CitySource = 'default' | 'geolocation' | 'manual';

interface CityChoice {
  city: CityName;
  source: CitySource;
}

const STORAGE_KEY = 'ticking.city';

const HINTS: Record<CitySource, string> = {
  geolocation: 'Según tu ubicación',
  manual: 'Elegiste otra ciudad',
  // Location was denied or unavailable, so claiming it came from there would be false.
  default: 'Elegí tu ciudad',
};

export const GEOLOCATION = new InjectionToken<Geolocation | null>('Geolocation', {
  providedIn: 'root',
  factory: () => (typeof navigator !== 'undefined' && navigator.geolocation) || null,
});

/**
 * The city the user is browsing. On the first visit it asks for the location once and picks
 * the nearest city; the result, or a manual choice, is remembered.
 */
@Injectable({ providedIn: 'root' })
export class CityService {
  private readonly geolocation = inject(GEOLOCATION);
  private readonly choice = signal<CityChoice>({ city: DEFAULT_CITY, source: 'default' });

  readonly cities = CITIES.map((city) => city.name);
  readonly city = computed(() => this.choice().city);
  readonly source = computed(() => this.choice().source);
  readonly hint = computed(() => HINTS[this.source()]);

  constructor() {
    const stored = this.restore();
    if (stored) {
      this.choice.set(stored);
    } else {
      this.detect();
    }
  }

  select(city: CityName): void {
    this.apply({ city, source: 'manual' });
  }

  private detect(): void {
    if (!this.geolocation) {
      this.apply({ city: DEFAULT_CITY, source: 'default' });
      return;
    }
    // A manual choice made while the browser is still asking must win.
    const applyUnlessChosen = (choice: CityChoice) => {
      if (this.source() !== 'manual') {
        this.apply(choice);
      }
    };
    this.geolocation.getCurrentPosition(
      ({ coords }) =>
        applyUnlessChosen({
          city: nearestCity(coords.latitude, coords.longitude),
          source: 'geolocation',
        }),
      () => applyUnlessChosen({ city: DEFAULT_CITY, source: 'default' }),
      { timeout: 8000, maximumAge: 60 * 60 * 1000 },
    );
  }

  private apply(choice: CityChoice): void {
    this.choice.set(choice);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(choice));
    } catch {
      // Without storage the choice lasts for this visit only.
    }
  }

  private restore(): CityChoice | null {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as CityChoice | null;
      return stored && CITIES.some((city) => city.name === stored.city) ? stored : null;
    } catch {
      return null;
    }
  }
}
