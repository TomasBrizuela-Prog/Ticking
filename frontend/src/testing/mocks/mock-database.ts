import { Injectable } from '@angular/core';
import { Hold, Order, Ticket } from '../../app/core/data/models';
import { createTicketToken } from './ticket-token';

const STORAGE_KEY = 'ticking.mock.tickets.v2';

function seedTicket(ticket: Omit<Ticket, 'token' | 'buyerEmail' | 'performanceId'>): Ticket {
  return {
    ...ticket,
    performanceId: `${ticket.eventId}-1`,
    buyerEmail: 'vos@ejemplo.com',
    token: createTicketToken(ticket.id, ticket.eventId, ticket.seatId ?? 'general'),
  };
}

function badBunnyTicket(number: number): Ticket {
  return seedTicket({
    id: `bad-bunny-12-${number}`,
    orderId: 'seed-bad-bunny',
    eventId: 'bad-bunny',
    eventName: 'Bad Bunny: World Tour',
    startsAt: '2027-03-13T21:00:00-03:00',
    whenLabel: 'Sábado 13 de marzo de 2027, 21 h',
    dateLabel: 'Sáb 13 mar',
    venue: 'Estadio Más Monumental, CABA',
    seatId: `monumental:sanmartin-alta:12:${number}`,
    sectorName: 'Platea San Martín alta',
    row: '12',
    number,
    gate: 'K',
  });
}

function seedTickets(): Ticket[] {
  return [
    seedTicket({
      id: 'fantasma-F-9',
      orderId: 'seed-fantasma',
      eventId: 'fantasma',
      eventName: 'El fantasma de la ópera',
      startsAt: '2027-02-20T20:30:00-03:00',
      whenLabel: 'Sábado 20 de febrero de 2027, 20.30 h',
      dateLabel: 'Sáb 20 feb',
      venue: 'Teatro Gran Rex, CABA',
      seatId: 'gran-rex:platea-alta:F:9',
      sectorName: 'Platea alta',
      row: 'F',
      number: 9,
      gate: '2',
    }),
    badBunnyTicket(7),
    badBunnyTicket(8),
  ];
}

/**
 * In-memory state shared by the mock repositories. Tickets survive reloads through
 * localStorage; holds and orders do not, as they are short lived.
 */
@Injectable()
export class MockDatabase {
  readonly holds = new Map<string, Hold>();
  /** Idempotency key -> hold id. */
  readonly holdKeys = new Map<string, string>();
  /** Performance id -> id of the user's single active hold for it. */
  readonly activeHolds = new Map<string, string>();
  readonly orders = new Map<string, Order>();
  private tickets: Ticket[] = this.restoreTickets();
  private sequence = 0;

  nextId(prefix: string): string {
    this.sequence++;
    return `${prefix}-${Date.now().toString(36)}-${this.sequence}`;
  }

  getActiveHold(performanceId: string): Hold | null {
    const id = this.activeHolds.get(performanceId);
    const hold = id ? this.holds.get(id) : undefined;
    return hold && hold.expiresAt > Date.now() ? hold : null;
  }

  releaseHold(holdId: string): void {
    for (const [performanceId, activeId] of this.activeHolds) {
      if (activeId === holdId) {
        this.activeHolds.delete(performanceId);
      }
    }
  }

  getTickets(): Ticket[] {
    return [...this.tickets].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }

  addTickets(tickets: Ticket[]): void {
    this.tickets = [...this.tickets, ...tickets];
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.tickets));
    } catch {
      // Storage can be unavailable (private mode, quota). Tickets then last for this visit.
    }
  }

  private restoreTickets(): Ticket[] {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return stored ? (JSON.parse(stored) as Ticket[]) : seedTickets();
    } catch {
      return seedTickets();
    }
  }
}
