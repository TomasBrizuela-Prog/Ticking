import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Observable, of } from 'rxjs';
import seed from '../../../../../backend/src/main/resources/seed/venues.json';
import { MockEventsRepository, findMockEvent } from '../../../testing/mocks/mock-events.repository';
import { provideTestData } from '../../../testing/venue-fixtures';
import { AuthService } from '../../core/auth/auth.service';
import { EventSummary } from '../../core/data/models';
import {
  EVENTS_REPOSITORY,
  INVENTORY_REPOSITORY,
  VENUES_REPOSITORY,
  VenuesRepository,
} from '../../core/data/repositories';
import { VenueSpec } from '../../core/venue/venue-spec';
import { EventDetail } from './event-detail';

const specOf = (id: string) => seed.find((venue) => venue.id === id)!.spec as unknown as VenueSpec;

/** Any mock event, played in the given seed venue at the venue's reference prices. */
function render(venueId: string) {
  const spec = specOf(venueId);
  const event: EventSummary = {
    ...findMockEvent('bad-bunny'),
    venueId,
    address: 'Av. Siempre Viva 123',
    zonePrices: spec.zones.map((zone) => ({
      id: zone.id,
      name: zone.name,
      price: zone.referencePrice,
    })),
  };
  class Events extends MockEventsRepository {
    override getById(): Observable<EventSummary> {
      return of(event);
    }
  }
  class Venues implements VenuesRepository {
    getSpec(): Observable<VenueSpec> {
      return of(spec);
    }
  }
  localStorage.clear();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      ...provideTestData(),
      { provide: EVENTS_REPOSITORY, useClass: Events },
      { provide: VENUES_REPOSITORY, useClass: Venues },
      { provide: AuthService, useValue: { user: () => ({ id: 'buyer' }) } },
    ],
  });
  const fixture = TestBed.createComponent(EventDetail);
  fixture.componentRef.setInput('id', 'bad-bunny');
  return fixture;
}

describe('EventDetail', () => {
  it('buys standing places without a seat map', async () => {
    const fixture = render('aerodromo');
    const inventory = TestBed.inject(INVENTORY_REPOSITORY);
    const createHold = vi.spyOn(inventory, 'createHold');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;

    expect(page.textContent).toContain('Comprar entradas');
    expect(page.querySelector('a[href*="/seats"]')).toBeNull();
    const card = [...page.querySelectorAll('app-standing-card')].find((candidate) =>
      candidate.textContent?.includes('Campo VIP'),
    )!;
    card.querySelector<HTMLButtonElement>('[aria-label="Una entrada más"]')!.click();
    await fixture.whenStable();
    card.querySelector<HTMLButtonElement>('[aria-label="Comprar Campo VIP"]')!.click();
    await fixture.whenStable();

    expect(createHold).toHaveBeenCalledWith(
      'bad-bunny',
      'bad-bunny-1',
      { seats: [], standing: [{ zoneId: 'vip', quantity: 2 }] },
      expect.any(String),
    );
    expect(navigate).toHaveBeenCalledWith(['/checkout', expect.any(String)]);
  });

  it('links every price of a stadium to the seats of its zone', async () => {
    const fixture = render('monumental');
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const link = page.querySelector<HTMLAnchorElement>('table a[data-zone="belgrano-media"]')!;

    expect(link.getAttribute('href')).toBe(
      '/events/bad-bunny/seats?performance=bad-bunny-1&zone=belgrano-media',
    );
    expect(page.querySelectorAll('app-standing-card')).toHaveLength(1);
    expect(page.querySelector('.practical')?.textContent).toContain('Av. Siempre Viva 123');

    link.dispatchEvent(new MouseEvent('mouseenter'));
    await fixture.whenStable();
    expect(page.querySelector('path[data-zone="belgrano-media"]')?.classList).toContain('active');
  });
});
