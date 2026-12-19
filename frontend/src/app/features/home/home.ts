import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, map, of, switchMap } from 'rxjs';
import { EventSummary } from '../../core/data/models';
import { EVENTS_REPOSITORY } from '../../core/data/repositories';
import { CityService } from '../../core/location/city.service';
import { queueNotes } from '../../core/queue/queue-note';
import { QUEUE_REPOSITORY } from '../../core/queue/queue.repository';
import { CarouselRow } from '../../shared/carousel-row/carousel-row';
import { Chip } from '../../shared/chip/chip';
import { Reveal } from '../../shared/motion/reveal';
import { scrollToTopThen } from '../../shared/motion/scroll-to-top';
import { Poster } from '../../shared/poster/poster';
import { PosterShapeArt } from '../../shared/poster/poster-shape';
import { Price } from '../../shared/price/price';
import { SectionHeader } from '../../shared/section-header/section-header';
import { HeroCarousel } from './hero-carousel';
import { HeroCarouselState } from './hero-carousel.state';

@Component({
  selector: 'app-home',
  imports: [
    CarouselRow,
    Chip,
    HeroCarousel,
    Poster,
    PosterShapeArt,
    Price,
    Reveal,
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

  /** "Venta con fila virtual" of the events that have one. */
  protected readonly queueNotes = toSignal(
    inject(QUEUE_REPOSITORY)
      .queued()
      .pipe(
        map((queued) => queueNotes(queued)),
        catchError(() => of(new Map<string, string>())),
      ),
    { initialValue: new Map<string, string>() },
  );

  protected readonly published = toSignal(this.events.getPublished(), { initialValue: [] });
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
    scrollToTopThen(() => this.hero.pin(event));
  }
}
