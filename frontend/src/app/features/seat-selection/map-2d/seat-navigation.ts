import { Seat } from '../../../core/venue/venue-layout';

export type Direction = 'left' | 'right' | 'up' | 'down';

const SIDEWAYS_PENALTY = 3;

/**
 * The seat an arrow key should move to, using the top-down positions (x to the right, z down
 * the screen). It prefers seats straight ahead over closer ones off to the side.
 */
export function neighbourSeat(seats: Seat[], from: Seat, direction: Direction): Seat | null {
  let best: Seat | null = null;
  let bestScore = Infinity;
  for (const seat of seats) {
    const dx = seat.position.x - from.position.x;
    const dz = seat.position.z - from.position.z;
    const along = { left: -dx, right: dx, up: -dz, down: dz }[direction];
    const sideways = Math.abs(direction === 'left' || direction === 'right' ? dz : dx);
    if (along <= 1) {
      continue;
    }
    const score = along + sideways * SIDEWAYS_PENALTY;
    if (score < bestScore) {
      best = seat;
      bestScore = score;
    }
  }
  return best;
}
