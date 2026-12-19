import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { provideTestData } from '../../../testing/venue-fixtures';
import { ADMIN_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { findMockEvent } from '../../../testing/mocks/mock-events.repository';
import { AdminHome } from './admin-home';

describe('AdminHome', () => {
  it('saves the picks in the order shown', async () => {
    const saveFeatured = vi.fn(() => of([]));
    TestBed.configureTestingModule({
      providers: [
        ...provideTestData(),
        {
          provide: ADMIN_REPOSITORY,
          useValue: {
            getFeatured: () => of([findMockEvent('bad-bunny'), findMockEvent('the-weeknd')]),
            saveFeatured,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(AdminHome);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const button = (text: string) =>
      [...page.querySelectorAll('button')].find(
        (candidate) =>
          candidate.textContent?.trim() === text || candidate.getAttribute('aria-label') === text,
      )!;

    button(`Bajar ${findMockEvent('bad-bunny').name}`).click();
    await fixture.whenStable();
    button('Guardar portada').click();

    expect(saveFeatured).toHaveBeenCalledWith(['the-weeknd', 'bad-bunny']);
  });
});
