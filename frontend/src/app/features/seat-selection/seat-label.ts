import { HeldSeat, HeldStanding, OrderedStanding } from '../../core/data/models';

/** "Platea San Martín alta, fila 12, asiento 7" */
export function seatLabel(seat: HeldSeat): string {
  return `${seat.sectorName}, fila ${seat.row}, asiento ${seat.number}`;
}

/** "Campo de pie × 2" */
export function standingLabel(standing: OrderedStanding | HeldStanding): string {
  return `${standing.name} × ${standing.quantity}`;
}

export interface PlaceLine {
  id: string;
  text: string;
  /** Final price of the whole line. */
  price: number;
}

/** One line per numbered seat and one per standing zone. */
export function placeLines(places: {
  seats: readonly HeldSeat[];
  standing: readonly OrderedStanding[];
}): PlaceLine[] {
  return [
    ...places.standing.map((standing) => ({
      id: `standing:${standing.name}`,
      text: standingLabel(standing),
      price: standing.price * standing.quantity,
    })),
    ...places.seats.map((seat) => ({ id: seat.seatId, text: seatLabel(seat), price: seat.price })),
  ];
}

export function placeCount(places: {
  seats: readonly HeldSeat[];
  standing: readonly OrderedStanding[];
}): number {
  return places.standing.reduce((sum, line) => sum + line.quantity, places.seats.length);
}
