import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, throwError } from 'rxjs';
import { VenueSpec } from '../../venue/venue-spec';
import { DataError, VenuesRepository } from '../repositories';

export interface StoredVenue {
  id: string;
  name: string;
  city: string;
  spec: VenueSpec;
}

@Injectable()
export class CatalogVenuesRepository implements VenuesRepository {
  private readonly http = inject(HttpClient);

  getSpec(venueId: string): Observable<VenueSpec> {
    return this.http.get<StoredVenue>(`/api/venues/${encodeURIComponent(venueId)}`).pipe(
      map(({ spec, city }) => ({ ...spec, city })),
      catchError(() => throwError(() => new DataError('NOT_FOUND'))),
    );
  }
}
