import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { toDataError } from './data-error';

describe('toDataError', () => {
  const codeOf = (error: unknown) =>
    firstValueFrom(toDataError(error)).catch((result: { code: string }) => result.code);

  it('tells the purchase limit apart from a taken seat', async () => {
    const limit = new HttpErrorResponse({ status: 409, error: { code: 'PURCHASE_LIMIT' } });
    const taken = new HttpErrorResponse({ status: 409, error: {} });

    expect(await codeOf(limit)).toBe('PURCHASE_LIMIT');
    expect(await codeOf(taken)).toBe('SEAT_UNAVAILABLE');
  });
});
