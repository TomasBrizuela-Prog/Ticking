import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable } from 'rxjs';
import { VenueSpec } from '../../venue/venue-spec';
import { MockVenuesRepository } from '../mock/mock-venues.repository';
import { VenuesRepository } from '../repositories';

export interface StoredVenue {
  id: string;
  name: string;
  city: string;
  spec: VenueSpec;
}

/** Venues from the backend, falling back to the sample files when it does not have one. */
@Injectable()
export class CatalogVenuesRepository implements VenuesRepository {
  private readonly http = inject(HttpClient);
  private readonly samples = inject(MockVenuesRepository);

  getSpec(venueId: string): Observable<VenueSpec> {
    return this.http.get<StoredVenue>(`/api/venues/${encodeURIComponent(venueId)}`).pipe(
      map(({ spec, city }) => ({ ...spec, city })),
      catchError(() => this.samples.getSpec(venueId)),
    );
  }
}
