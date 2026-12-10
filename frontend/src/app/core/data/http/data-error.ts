import { HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { DataError, DataErrorCode } from '../repositories';

const CODES: Record<number, DataErrorCode> = {
  404: 'NOT_FOUND',
  409: 'SEAT_UNAVAILABLE',
  410: 'HOLD_EXPIRED',
};

/** Turns the backend's answers into the errors the features understand. */
export function toDataError(error: unknown): Observable<never> {
  const code = error instanceof HttpErrorResponse ? CODES[error.status] : undefined;
  return throwError(() => (code ? new DataError(code) : error));
}
