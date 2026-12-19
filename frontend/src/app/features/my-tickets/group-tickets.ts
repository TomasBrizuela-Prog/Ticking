import { Ticket } from '../../core/data/models';

export interface TicketGroup {
  /** One performance of an event. */
  key: string;
  eventName: string;
  whenLabel: string;
  venue: string;
  tickets: Ticket[];
}

/** One group per performance, in the order the tickets come (soonest first). */
export function groupByEvent(tickets: Ticket[]): TicketGroup[] {
  const groups = new Map<string, TicketGroup>();
  for (const ticket of tickets) {
    const { eventId, eventName, whenLabel, venue } = ticket;
    const key = `${eventId} ${ticket.startsAt}`;
    const group = groups.get(key) ?? { key, eventName, whenLabel, venue, tickets: [] };
    group.tickets.push(ticket);
    groups.set(key, group);
  }
  return [...groups.values()];
}
