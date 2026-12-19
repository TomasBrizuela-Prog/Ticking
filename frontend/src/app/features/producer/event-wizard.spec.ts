import { emptyDraft, EventWizard, finalPrice, venueClock } from './event-wizard';

const VENUE = {
  id: 'theatre',
  name: 'Teatro',
  zones: [
    { id: 'platea', name: 'Platea' },
    { id: 'palco', name: 'Palco' },
  ],
};

describe('EventWizard', () => {
  let wizard: EventWizard;

  beforeEach(() => {
    wizard = new EventWizard();
    wizard.load(emptyDraft('draft-1'));
  });

  it('includes the service charge in the price the buyer sees', () => {
    expect(finalPrice(1_000_000)).toBe(1_100_000);
  });

  it('does not advance while the step is incomplete', () => {
    wizard.next();

    expect(wizard.step()).toBe(0);
    expect(wizard.problem()).toBeTruthy();

    wizard.update({ name: 'Mi show' });
    wizard.next();

    expect(wizard.step()).toBe(1);
  });

  it('can be published only when every step is complete', () => {
    wizard.update({ name: 'Mi show' });
    wizard.setPerformance(0, { date: '2027-03-01' });
    wizard.selectVenue(VENUE);
    wizard.setBasePrice('platea', 20000);

    expect(wizard.canPublish()).toBe(false);

    wizard.setBasePrice('palco', 35000);

    expect(wizard.canPublish()).toBe(true);
  });

  it('keeps typed prices when the venue is chosen again', () => {
    wizard.selectVenue(VENUE);
    wizard.setBasePrice('platea', 20000);
    wizard.selectVenue(VENUE);

    expect(wizard.draft().prices[0].basePrice).toBe(2_000_000);
  });

  it('ignores prices that are not positive numbers', () => {
    wizard.selectVenue(VENUE);
    wizard.setBasePrice('platea', Number.NaN);
    wizard.setBasePrice('palco', -5);

    expect(wizard.draft().prices.map((price) => price.basePrice)).toEqual([0, 0]);
  });

  it('adds and removes performances', () => {
    wizard.addPerformance();
    wizard.setPerformance(1, { date: '2027-03-02' });
    wizard.removePerformance(0);

    expect(wizard.draft().performances).toEqual([{ date: '2027-03-02', time: '21:00' }]);
  });
});

describe('venueClock', () => {
  it('reads an instant in the time of the venues', () => {
    expect(venueClock('2027-03-01T00:30:00Z')).toBe('2027-02-28 21:30');
  });
});
