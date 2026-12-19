import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, of } from 'rxjs';
import { AuthService } from '../../auth/auth.service';
import { Hold, HoldSelection, PerformanceAvailability, SeatInventory } from '../models';
import { InventoryRepository } from '../repositories';
import { toDataError } from './data-error';

/** Seat availability and holds. The backend decides who gets each seat. */
@Injectable()
export class HttpInventoryRepository implements InventoryRepository {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  getAvailability(eventId: string): Observable<PerformanceAvailability[]> {
    return this.http
      .get<PerformanceAvailability[]>(`/api/events/${encodeURIComponent(eventId)}/availability`)
      .pipe(catchError(toDataError));
  }

  getInventory(eventId: string, performanceId: string): Observable<SeatInventory> {
    return this.http
      .get<SeatInventory>(`/api/events/${encodeURIComponent(eventId)}/inventory`, {
        params: { performanceId },
      })
      .pipe(catchError(toDataError));
  }

  createHold(
    eventId: string,
    performanceId: string,
    selection: HoldSelection,
    idempotencyKey: string,
  ): Observable<Hold> {
    return this.http
      .post<Hold>('/api/holds', { eventId, performanceId, ...selection, idempotencyKey })
      .pipe(catchError(toDataError));
  }

  releaseHold(holdId: string): Observable<void> {
    return this.http
      .delete<void>(`/api/holds/${encodeURIComponent(holdId)}`)
      .pipe(catchError(toDataError));
  }

  getActiveHold(performanceId: string): Observable<Hold | null> {
    if (!this.auth.user()) {
      return of(null);
    }
    return this.http.get<Hold | null>('/api/holds/active', { params: { performanceId } }).pipe(
      // No content means there is no hold.
      map((hold) => hold ?? null),
      catchError(toDataError),
    );
  }
}
