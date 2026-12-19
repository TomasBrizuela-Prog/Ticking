import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import seed from '../../../../../backend/src/main/resources/seed/venues.json';
import { provideTestData } from '../../../testing/venue-fixtures';
import { VENUES_REPOSITORY, VenuesRepository } from '../../core/data/repositories';
import { VenueSpec } from '../../core/venue/venue-spec';
import { SeatSelectionPage } from './seat-selection-page';
import { WEBGL_AVAILABLE } from './webgl-support';

const spec = seed.find((venue) => venue.id === 'monumental')!.spec as unknown as VenueSpec;

class StadiumVenues implements VenuesRepository {
  getSpec(venueId: string): Observable<VenueSpec> {
    return of({ ...spec, id: venueId });
  }
}

describe('SeatSelectionPage in a stadium without WebGL', () => {
  async function render() {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        ...provideTestData(),
        { provide: VENUES_REPOSITORY, useClass: StadiumVenues },
        { provide: WEBGL_AVAILABLE, useValue: false },
      ],
    });
    const fixture = TestBed.createComponent(SeatSelectionPage);
    fixture.componentRef.setInput('id', 'bad-bunny');
    await fixture.whenStable();
    return fixture;
  }

  it('shows the section map and then the seat grid of the chosen section', async () => {
    const fixture = await render();
    const page = fixture.nativeElement as HTMLElement;
    const section = page.querySelector<SVGElement>('[data-sector="belgrano-media-a"]')!;
    expect(page.querySelectorAll('polygon.section')).toHaveLength(55);

    section.dispatchEvent(new MouseEvent('click'));
    await fixture.whenStable();

    expect(page.querySelector('app-section-card h2')?.textContent).toContain('Belgrano media A');
    expect(page.querySelectorAll('circle.seat').length).toBeGreaterThan(100);
    expect(page.querySelector('app-night-venue-view')).toBeNull();
  });
});
