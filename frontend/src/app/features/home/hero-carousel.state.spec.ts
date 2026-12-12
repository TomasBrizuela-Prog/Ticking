import { findMockEvent } from '../../../testing/mocks/mock-events.repository';
import { HeroCarouselState } from './hero-carousel.state';

describe('HeroCarouselState', () => {
  const featured = ['bad-bunny', 'the-weeknd', 'dua-lipa', 'superclasico'].map(findMockEvent);
  let state: HeroCarouselState;

  beforeEach(() => {
    state = new HeroCarouselState();
    state.setSlides(featured);
  });

  const pile = () => Object.fromEntries(state.pile());

  it('starts on the first featured event', () => {
    expect(state.active()?.id).toBe('bad-bunny');
    expect(state.activeThumbnail()).toBe(0);
  });

  it('wraps around in both directions', () => {
    state.previous();
    expect(state.active()?.id).toBe('superclasico');
    state.next();
    expect(state.active()?.id).toBe('bad-bunny');
  });

  it('stacks the active poster in front of the next two featured ones', () => {
    expect(pile()).toEqual({ 'bad-bunny': 'front', 'the-weeknd': 'second', 'dua-lipa': 'third' });
    state.next();
    expect(pile()).toEqual({ 'the-weeknd': 'front', 'bad-bunny': 'second', 'dua-lipa': 'third' });
  });

  it('shows a pinned event that is not featured, with no active thumbnail', () => {
    state.pin(findMockEvent('cosquin-rock'));

    expect(state.active()?.id).toBe('cosquin-rock');
    expect(state.activeThumbnail()).toBeNull();
    expect(state.posters().map((event) => event.id)).toContain('cosquin-rock');
    expect(pile()['cosquin-rock']).toBe('front');
  });

  it('returns to the carousel from a pinned event', () => {
    state.goTo(2);
    state.pin(findMockEvent('fantasma'));
    state.next();

    expect(state.active()?.id).toBe('superclasico');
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
    state.pin(findMockEvent('cosquin-rock'));

    expect(state.autoplaying()).toBe(false);
  });
});
