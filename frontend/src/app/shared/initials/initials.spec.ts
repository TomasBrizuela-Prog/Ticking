import { initials } from './initials';

describe('initials', () => {
  it('uses the first and last word', () => {
    expect(initials('Carla Cliente')).toBe('CC');
    expect(initials('  ana maría pérez ')).toBe('AP');
  });

  it('works with a single word or none', () => {
    expect(initials('Tomás')).toBe('T');
    expect(initials('')).toBe('');
  });
});
