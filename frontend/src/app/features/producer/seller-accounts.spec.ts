import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { PRODUCER_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { SellerAccounts } from './seller-accounts';

describe('SellerAccounts', () => {
  const account = {
    organizationId: 'o1',
    organizationName: 'Norte Producciones',
    status: 'connected',
    mpUserId: '123',
    connectedAt: '2027-01-01T12:00:00Z',
  };
  const repository = {
    completeConnection: vi.fn(() => of(account)),
    getSellerAccounts: vi.fn(() => of([account])),
  };

  it('finishes the connection on the way back and removes the code from the address', async () => {
    const queryParamMap = convertToParamMap({ code: 'abc', state: 'xyz' });
    TestBed.configureTestingModule({
      providers: [
        { provide: PRODUCER_REPOSITORY, useValue: repository },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap } } },
      ],
    });
    const replaced = vi.spyOn(TestBed.inject(Location), 'replaceState');
    const fixture = TestBed.createComponent(SellerAccounts);
    await fixture.whenStable();

    expect(repository.completeConnection).toHaveBeenCalledWith('abc', 'xyz');
    expect(replaced).toHaveBeenCalledWith('/producer/payments');
    expect(fixture.nativeElement.textContent).toContain('Conectamos la cuenta de Norte');
  });

  it('explains why it cannot disconnect while payments or refunds are in process', async () => {
    const queryParamMap = convertToParamMap({});
    const refusing = {
      ...repository,
      disconnectSeller: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 409 }))),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: PRODUCER_REPOSITORY, useValue: refusing },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap } } },
      ],
    });
    const fixture = TestBed.createComponent(SellerAccounts);
    await fixture.whenStable();
    const click = (label: string) => {
      const button = [...fixture.nativeElement.querySelectorAll('button')].find((candidate) =>
        (candidate as HTMLElement).textContent?.includes(label),
      ) as HTMLButtonElement;
      button.click();
      fixture.detectChanges();
    };

    click('Desconectar');
    click('Sí, desconectar');
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(
      'mientras haya pagos o reembolsos en curso',
    );
  });
});
