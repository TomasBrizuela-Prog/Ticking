import { Vector3 } from 'three';
import { Seat, VenueLayout } from '../../../core/venue/venue-layout';

export interface CameraPose {
  position: Vector3;
  target: Vector3;
  fov: number;
}

export interface Orbit {
  /** Radians around the vertical axis. */
  azimuth: number;
  /** Radians from straight above. */
  polar: number;
  /** 1 fits the venue; larger is closer. */
  zoom: number;
}

export const GENERAL_ORBIT: Orbit = { azimuth: 0, polar: (50 * Math.PI) / 180, zoom: 1 };
export const POLAR_LIMITS = [(20 * Math.PI) / 180, (68 * Math.PI) / 180] as const;
export const ZOOM_LIMITS = [0.75, 2] as const;

const GENERAL_FOV = 30;
const SEAT_FOV = 60;
const EYE_HEIGHT = 30;
/** Leaning forward keeps the camera out of the higher row behind. */
const EYE_ADVANCE = 6;
const UP = new Vector3(0, 1, 0);

/** Camera orbiting the center, far enough for the whole venue to fit the viewport. */
export function generalPose(layout: VenueLayout, orbit: Orbit, aspect: number): CameraPose {
  const halfHeight = Math.tan((GENERAL_FOV * Math.PI) / 360);
  const limitingHalf = Math.min(halfHeight * aspect, halfHeight * 1.6);
  const distance = (layout.radius * 1.1) / limitingHalf / orbit.zoom;
  const target = new Vector3(0, 20, 0);
  const position = new Vector3(
    Math.sin(orbit.polar) * Math.sin(orbit.azimuth),
    Math.cos(orbit.polar),
    Math.sin(orbit.polar) * Math.cos(orbit.azimuth),
  )
    .multiplyScalar(distance)
    .add(target);
  return { position, target, fov: GENERAL_FOV };
}

/** What someone sitting in the seat sees, optionally turning their head by `yaw` radians. */
export function seatPose(layout: VenueLayout, seat: Seat, yaw: number): CameraPose {
  const seatPosition = new Vector3(seat.position.x, seat.position.y, seat.position.z);
  const focus = new Vector3(layout.focus.x, layout.focus.y, layout.focus.z);
  const forward = focus.clone().sub(seatPosition).setY(0).normalize();
  const position = seatPosition.addScaledVector(forward, EYE_ADVANCE);
  position.y += EYE_HEIGHT;
  const target = focus.sub(position).applyAxisAngle(UP, yaw).add(position);
  return { position, target, fov: SEAT_FOV };
}

export function mixPoses(from: CameraPose, to: CameraPose, amount: number): CameraPose {
  return {
    position: from.position.clone().lerp(to.position, amount),
    target: from.target.clone().lerp(to.target, amount),
    fov: from.fov + (to.fov - from.fov) * amount,
  };
}

/** Fast start, long soft landing. */
export function easeOut(progress: number): number {
  return 1 - (1 - progress) ** 4;
}
