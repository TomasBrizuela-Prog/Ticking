import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable, of, shareReplay, switchMap, throwError } from 'rxjs';
import { RoomSpec, RowsSpec, VenueSpec } from '../../venue/venue-spec';
import { DataError, VenuesRepository } from '../repositories';

interface VenueEntry {
  file: string;
  name: string;
}

// Several mock venues share a spec file; only the id and name change.
const BOWL = 'monumental';
const THEATRE = 'theatre';

const VENUES: Record<string, VenueEntry> = {
  monumental: { file: BOWL, name: 'Estadio Más Monumental' },
  'movistar-arena': { file: BOWL, name: 'Movistar Arena' },
  'quality-arena': { file: BOWL, name: 'Quality Arena' },
  kempes: { file: BOWL, name: 'Estadio Mario A. Kempes' },
  aerodromo: { file: BOWL, name: 'Aeródromo Santa María' },
  metropolitano: { file: BOWL, name: 'Metropolitano' },
  arroyito: { file: BOWL, name: 'Gigante de Arroyito' },
  'arena-maipu': { file: BOWL, name: 'Arena Maipú' },
  'gran-rex': { file: THEATRE, name: 'Teatro Gran Rex' },
  libertador: { file: THEATRE, name: 'Teatro del Libertador' },
  opera: { file: THEATRE, name: 'Teatro Ópera' },
  circulo: { file: THEATRE, name: 'Teatro El Círculo' },
  independencia: { file: THEATRE, name: 'Teatro Independencia' },
  'cinema-room-1': { file: 'cinema-room-1', name: 'Cine Sala 1' },
};

function isRoom(spec: VenueSpec | RoomSpec): spec is RoomSpec {
  return 'template' in spec;
}

/** Applies a room file on top of its base template. */
export function composeRoom(template: RowsSpec, room: RoomSpec): RowsSpec {
  return { ...template, id: room.id, name: room.name, patch: room.patch };
}

@Injectable()
export class MockVenuesRepository implements VenuesRepository {
  private readonly http = inject(HttpClient);
  private readonly cache = new Map<string, Observable<VenueSpec>>();

  getSpec(venueId: string): Observable<VenueSpec> {
    const entry = VENUES[venueId];
    if (!entry) {
      return throwError(() => new DataError('NOT_FOUND'));
    }
    let spec = this.cache.get(venueId);
    if (!spec) {
      spec = this.load(entry.file).pipe(
        map((loaded) => ({ ...loaded, id: venueId, name: entry.name })),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
      this.cache.set(venueId, spec);
    }
    return spec;
  }

  private load(file: string): Observable<VenueSpec> {
    return this.fetch<VenueSpec | RoomSpec>(file).pipe(
      switchMap((spec) =>
        isRoom(spec)
          ? this.fetch<RowsSpec>(spec.template).pipe(map((template) => composeRoom(template, spec)))
          : of(spec),
      ),
    );
  }

  private fetch<T>(file: string): Observable<T> {
    return this.http.get<T>(`assets/venues/${file}.json`);
  }
}
