import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { switchMap } from 'rxjs';
import { CategoryId, EventSummary } from '../../core/data/models';
import { EVENTS_REPOSITORY } from '../../core/data/repositories';
import { CityService } from '../../core/location/city.service';
import { CarouselRow } from '../../shared/carousel-row/carousel-row';
import { Chip } from '../../shared/chip/chip';
import { prefersReducedMotion } from '../../shared/motion/prefers-reduced-motion';
import { Poster } from '../../shared/poster/poster';
import { PosterShapeArt } from '../../shared/poster/poster-shape';
import { Price } from '../../shared/price/price';
import { SectionHeader } from '../../shared/section-header/section-header';
import { HeroCarousel } from './hero-carousel';
import { HeroCarouselState } from './hero-carousel.state';

/** Home section each category tile jumps to, until category pages exist. */
const CATEGORY_SECTIONS: Record<CategoryId, string> = {
  recitales: 'semana',
  deportes: 'semana',
  teatro: 'semana',
  festivales: 'ranking',
  cine: 'cartelera',
};

@Component({
  selector: 'app-home',
  imports: [
    CarouselRow,
    Chip,
    HeroCarousel,
    Poster,
    PosterShapeArt,
    Price,
    RouterLink,
    SectionHeader,
  ],
  templateUrl: './home.html',
  styleUrl: './home.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  private readonly events = inject(EVENTS_REPOSITORY);
  protected readonly location = inject(CityService);
  protected readonly hero = new HeroCarouselState();
  protected readonly categorySections = CATEGORY_SECTIONS;

  protected readonly ranking = toSignal(this.events.getMostSearched(), { initialValue: [] });
  protected readonly categories = toSignal(this.events.getCategories(), { initialValue: [] });
  protected readonly movies = toSignal(this.events.getMovies(), { initialValue: [] });
  /** Undefined while loading, so the empty state does not flash. */
  protected readonly thisWeek = toSignal(
    toObservable(this.location.city).pipe(switchMap((city) => this.events.getThisWeek(city))),
  );

  constructor() {
    this.events
      .getFeatured()
      .pipe(takeUntilDestroyed())
      .subscribe((featured) => this.hero.setSlides(featured));
  }

  protected showInHero(event: EventSummary): void {
    this.hero.pin(event);
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }
}
