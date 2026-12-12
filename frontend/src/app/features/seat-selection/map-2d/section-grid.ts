import { Seat, VenueLayout } from '../../../core/venue/venue-layout';

const COLUMN = 10;
const ROW = 12;

/**
 * One section as a flat grid: rows from the front down, seats left to right. It is a layout
 * of its own, so the 2D seat map draws and navigates it like any venue.
 */
export function sectionGridLayout(layout: VenueLayout, sectorId: string): VenueLayout {
  const seats = layout.seats.filter((seat) => seat.sectorId === sectorId);
  const rows = [...new Set(seats.map((seat) => seat.row))];
  const counts = new Map<string, number>();
  for (const seat of seats) {
    counts.set(seat.row, Math.max(counts.get(seat.row) ?? 0, seat.number));
  }
  const widest = Math.max(1, ...counts.values()) * COLUMN;
  const placed: Seat[] = seats.map((seat) => ({
    ...seat,
    position: {
      x: (seat.number - (counts.get(seat.row)! + 1) / 2) * COLUMN,
      y: 0,
      z: rows.indexOf(seat.row) * ROW,
    },
  }));
  return {
    ...layout,
    seats: placed,
    stage: {
      kind: 'stage',
      label: 'Frente',
      position: { x: 0, y: 0, z: -ROW * 3 },
      width: widest * 0.6,
      height: 0,
      depth: ROW * 1.5,
    },
    field: null,
    radius: widest / 2 + COLUMN * 2,
    seatRadius: COLUMN * 0.4,
  };
}
