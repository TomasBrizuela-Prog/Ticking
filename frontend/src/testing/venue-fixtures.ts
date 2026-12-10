import { Provider } from '@angular/core';
import { Observable, of } from 'rxjs';
import { MOCK_LATENCY } from '../app/core/data/mock/mock-latency';
import { provideMockData } from '../app/core/data/mock/provide-mock-data';
import { composeRoom } from '../app/core/data/mock/mock-venues.repository';
import { VENUES_REPOSITORY, VenuesRepository } from '../app/core/data/repositories';
import { BowlSpec, RoomSpec, RowsSpec, VenueSpec } from '../app/core/venue/venue-spec';
import cinemaBase from '../assets/venues/cinema-base.json';
import cinemaRoom from '../assets/venues/cinema-room-1.json';
import monumental from '../assets/venues/monumental.json';
import theatre from '../assets/venues/theatre.json';

export const MONUMENTAL = monumental as unknown as BowlSpec;
export const THEATRE = theatre as unknown as RowsSpec;
export const CINEMA_BASE = cinemaBase as unknown as RowsSpec;
export const CINEMA_ROOM = composeRoom(CINEMA_BASE, cinemaRoom as RoomSpec);

/** Serves the real spec files without HTTP. */
class FixtureVenuesRepository implements VenuesRepository {
  getSpec(venueId: string): Observable<VenueSpec> {
    return of(venueId === CINEMA_ROOM.id ? CINEMA_ROOM : { ...MONUMENTAL, id: venueId });
  }
}

/** The mock data layer, answering synchronously. */
export function provideTestData(): Provider[] {
  return [
    ...provideMockData(),
    { provide: VENUES_REPOSITORY, useClass: FixtureVenuesRepository },
    { provide: MOCK_LATENCY, useValue: 0 },
  ];
}
