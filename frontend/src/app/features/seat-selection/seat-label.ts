import { HeldSeat } from '../../core/data/models';

/** "Platea San Martín alta, fila 12, asiento 7" */
export function seatLabel(seat: HeldSeat, standingIndex: number): string {
  return seat.row === null
    ? `${seat.sectorName}, entrada ${standingIndex + 1}`
    : `${seat.sectorName}, fila ${seat.row}, asiento ${seat.number}`;
}
