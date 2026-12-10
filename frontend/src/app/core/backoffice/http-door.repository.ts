import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { forkJoin, map, Observable } from 'rxjs';
import { DoorEvent, ScanResult } from './backoffice.models';
import { DoorRepository } from './backoffice.repositories';
import { MockDoorRepository } from './mock-door.repository';

interface AssignedEvent {
  id: string;
  name: string;
  venueName: string;
}

/**
 * The assigned events come from the backend, followed by the sample ones. Tickets only exist
 * in this browser until the backend sells them, so validation is still local.
 */
@Injectable()
export class HttpDoorRepository implements DoorRepository {
  private readonly http = inject(HttpClient);
  private readonly samples = inject(MockDoorRepository);

  getAssignedEvents(): Observable<DoorEvent[]> {
    return forkJoin([
      this.http.get<AssignedEvent[]>('/api/staff/events'),
      this.samples.getAssignedEvents(),
    ]).pipe(
      map(([assigned, samples]) => [
        ...assigned.map(({ id, name, venueName }) => ({ id, name, venue: venueName })),
        ...samples.map((event) => ({ ...event, name: `${event.name} (ejemplo)` })),
      ]),
    );
  }

  validate(code: string, eventId: string): Observable<ScanResult> {
    return this.samples.validate(code, eventId);
  }
}
