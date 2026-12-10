import { Ticket } from '../../core/data/models';

export interface TicketGroup {
  eventId: string;
  eventName: string;
  whenLabel: string;
  venue: string;
  tickets: Ticket[];
}

/** One group per event, in the order the tickets come (soonest first). */
export function groupByEvent(tickets: Ticket[]): TicketGroup[] {
  const groups = new Map<string, TicketGroup>();
  for (const ticket of tickets) {
    const { eventId, eventName, whenLabel, venue } = ticket;
    const group = groups.get(eventId) ?? { eventId, eventName, whenLabel, venue, tickets: [] };
    group.tickets.push(ticket);
    groups.set(eventId, group);
  }
  return [...groups.values()];
}
