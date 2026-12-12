import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { DoorEvent, ScanResult } from './backoffice.models';
import { DoorRepository } from './backoffice.repositories';

interface AssignedEvent {
  id: string;
  name: string;
  venueName: string;
  performances: { id: string; startsAt: string }[];
}

/** The door of the events assigned to the staff member. A ticket only gets in once. */
@Injectable()
export class HttpDoorRepository implements DoorRepository {
  private readonly http = inject(HttpClient);

  getAssignedEvents(): Observable<DoorEvent[]> {
    return this.http.get<AssignedEvent[]>('/api/staff/events').pipe(
      map((events) =>
        events.map(({ id, name, venueName, performances }) => ({
          id,
          name,
          venue: venueName,
          performances,
        })),
      ),
    );
  }

  validate(code: string, eventId: string, performanceId?: string): Observable<ScanResult> {
    return this.http.post<ScanResult>(
      `/api/staff/events/${encodeURIComponent(eventId)}/validations`,
      { code, performanceId },
    );
  }
}
