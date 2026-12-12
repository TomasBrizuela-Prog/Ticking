import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { MockDatabase } from './mock-database';
import { MOCK_LATENCY, respond } from './mock-latency';
import { DoorEvent, ScanResult } from '../../app/core/backoffice/backoffice.models';
import { DoorRepository } from '../../app/core/backoffice/backoffice.repositories';

const ASSIGNED: DoorEvent[] = [
  {
    id: 'bad-bunny',
    name: 'Bad Bunny: World Tour',
    venue: 'Estadio Más Monumental',
    performances: [{ id: 'bad-bunny-1', startsAt: '2027-03-13T21:00:00-03:00' }],
  },
  {
    id: 'fantasma',
    name: 'El fantasma de la ópera',
    venue: 'Teatro Gran Rex',
    performances: [{ id: 'fantasma-1', startsAt: '2027-02-20T20:30:00-03:00' }],
  },
];

/**
 * Checks codes against the mock tickets. A code is the content of the QR or the ticket id
 * typed by hand.
 */
@Injectable()
export class MockDoorRepository implements DoorRepository {
  private readonly database = inject(MockDatabase);
  private readonly latency = inject(MOCK_LATENCY);
  private readonly used = new Set<string>();

  getAssignedEvents(): Observable<DoorEvent[]> {
    return respond(this.latency, () => ASSIGNED);
  }

  validate(code: string, eventId: string): Observable<ScanResult> {
    return respond(this.latency, () => {
      const wanted = code.trim();
      const ticket = this.database
        .getTickets()
        .find((candidate) => candidate.token === wanted || candidate.id === wanted);
      if (!ticket) {
        return { outcome: 'invalid', detail: null };
      }
      const seat = ticket.row ? `, fila ${ticket.row}, asiento ${ticket.number}` : '';
      const detail = `${ticket.sectorName}${seat}`;
      if (ticket.eventId !== eventId) {
        return { outcome: 'wrongEvent', detail: `Es para ${ticket.eventName}` };
      }
      if (this.used.has(ticket.id)) {
        return { outcome: 'used', detail };
      }
      this.used.add(ticket.id);
      return { outcome: 'valid', detail };
    });
  }
}
