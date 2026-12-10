import { findMockEvent } from '../../core/data/mock/mock-events.repository';
import { HeroCarouselState } from './hero-carousel.state';

describe('HeroCarouselState', () => {
  const featured = ['lumbre', 'noche', 'vera', 'clasico'].map(findMockEvent);
  let state: HeroCarouselState;

  beforeEach(() => {
    state = new HeroCarouselState();
    state.setSlides(featured);
  });

  const pile = () => Object.fromEntries(state.pile());

  it('starts on the first featured event', () => {
    expect(state.active()?.id).toBe('lumbre');
    expect(state.activeThumbnail()).toBe(0);
  });

  it('wraps around in both directions', () => {
    state.previous();
    expect(state.active()?.id).toBe('clasico');
    state.next();
    expect(state.active()?.id).toBe('lumbre');
  });

  it('stacks the active poster in front of the next two featured ones', () => {
    expect(pile()).toEqual({ lumbre: 'front', noche: 'second', vera: 'third' });
    state.next();
    expect(pile()).toEqual({ noche: 'front', lumbre: 'second', vera: 'third' });
  });

  it('shows a pinned event that is not featured, with no active thumbnail', () => {
    state.pin(findMockEvent('sierras'));

    expect(state.active()?.id).toBe('sierras');
    expect(state.activeThumbnail()).toBeNull();
    expect(state.posters().map((event) => event.id)).toContain('sierras');
    expect(pile()['sierras']).toBe('front');
  });

  it('returns to the carousel from a pinned event', () => {
    state.goTo(2);
    state.pin(findMockEvent('tango'));
    state.next();

    expect(state.active()?.id).toBe('clasico');
    expect(state.activeThumbnail()).toBe(3);
  });

  it('autoplays only while nothing pauses it', () => {
    expect(state.autoplaying()).toBe(true);

    state.setPaused('hover', true);
    state.setPaused('focus', true);
    state.setPaused('hover', false);
    expect(state.autoplaying()).toBe(false);

    state.setPaused('focus', false);
    expect(state.autoplaying()).toBe(true);
  });

  it('does not autoplay while an event is pinned', () => {
    state.pin(findMockEvent('sierras'));

    expect(state.autoplaying()).toBe(false);
  });
});
