import { toLocalInput, toSettings } from './queue-form';

describe('queue form', () => {
  it('reads what was typed, with the turn in minutes and the opening as an instant', () => {
    const opensAt = '2027-03-01T15:00:00.000Z';
    const form = new FormData();
    form.set('enabled', 'on');
    form.set('opensAt', toLocalInput(opensAt));
    form.set('admissionBatch', '50');
    form.set('admissionIntervalSeconds', '10');
    form.set('maxActive', '200');
    form.set('admissionTtlMinutes', '15');
    const current = {
      performanceId: 'p',
      eventId: 'e',
      enabled: false,
      opensAt: null,
      admissionBatch: 1,
      admissionIntervalSeconds: 1,
      maxActive: 1,
      admissionTtlSeconds: 60,
    };

    expect(toSettings(current, form)).toEqual({
      performanceId: 'p',
      eventId: 'e',
      enabled: true,
      opensAt,
      admissionBatch: 50,
      admissionIntervalSeconds: 10,
      maxActive: 200,
      admissionTtlSeconds: 900,
    });
  });
});
