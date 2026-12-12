import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { findMockEvent } from '../../../testing/mocks/mock-events.repository';
import { HeroCarousel } from './hero-carousel';
import { AUTOPLAY_INTERVAL_MS, HeroCarouselState } from './hero-carousel.state';

describe('HeroCarousel autoplay', () => {
  let state: HeroCarouselState;
  let element: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    state = new HeroCarouselState();
    state.setSlides(['bad-bunny', 'the-weeknd'].map(findMockEvent));
    const fixture = TestBed.createComponent(HeroCarousel);
    fixture.componentRef.setInput('state', state);
    element = fixture.nativeElement as HTMLElement;
    TestBed.tick();
  });

  afterEach(() => vi.useRealTimers());

  it('advances every seven seconds', () => {
    vi.advanceTimersByTime(AUTOPLAY_INTERVAL_MS);

    expect(state.active()?.id).toBe('the-weeknd');
  });

  it('waits while the pointer is over it', () => {
    element.dispatchEvent(new Event('pointerenter'));
    TestBed.tick();
    vi.advanceTimersByTime(AUTOPLAY_INTERVAL_MS * 2);

    expect(state.active()?.id).toBe('bad-bunny');
  });
});
