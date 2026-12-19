import { Vector3 } from 'three';
import { StadiumSpec } from '../../../../core/venue/venue-spec';
import { CameraPose, mixPoses } from '../camera-poses';
import { representativeSeat, sectorFrame } from './stadium-frames';

export interface Look {
  /** Radians to the left or right. */
  yaw: number;
  /** Radians up or down. */
  pitch: number;
}

/** The overview allows only a limited orbit around its starting point. */
export const OVERVIEW_YAW_LIMIT = (38 * Math.PI) / 180;
export const OVERVIEW_PITCH_LIMIT = (12 * Math.PI) / 180;
/** How far the head turns in "Ver desde acá". */
export const LOOK_YAW_LIMIT = (55 * Math.PI) / 180;
export const LOOK_PITCH_LIMIT = (20 * Math.PI) / 180;
export const SEATS_YAW_LIMIT = (30 * Math.PI) / 180;
export const SEATS_ZOOM_LIMITS = [0.8, 3.2] as const;

export const EYE_HEIGHT = 1.2;
const OVERVIEW_FOV = 34;
const SECTION_FOV = 40;
const VIEW_FOV = 68;
const SEATS_FOV = 36;
const UP = new Vector3(0, 1, 0);

const clamp = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value));

function halfTangent(fov: number): number {
  return Math.tan((fov * Math.PI) / 360);
}

/** Position on a sphere around `target`: azimuth from +x, elevation from the floor. */
function around(target: Vector3, azimuth: number, elevation: number, distance: number): Vector3 {
  return new Vector3(
    Math.cos(elevation) * Math.cos(azimuth),
    Math.sin(elevation),
    Math.cos(elevation) * Math.sin(azimuth),
  )
    .multiplyScalar(distance)
    .add(target);
}

/** The whole stadium from above the end opposite the stage. */
export function overviewPose(spec: StadiumSpec, look: Look, aspect: number): CameraPose {
  const radius = spec.footprint.radiusX + 45;
  // On a narrow screen the width limits the view; on a wide one, the height.
  const fit = Math.min(halfTangent(OVERVIEW_FOV) * aspect, halfTangent(OVERVIEW_FOV) * 1.5);
  const distance = (radius * 1.13) / fit;
  const target = new Vector3(2, -6, 0);
  const elevation = (40 * Math.PI) / 180 + clamp(look.pitch, OVERVIEW_PITCH_LIMIT);
  return {
    position: around(target, clamp(look.yaw, OVERVIEW_YAW_LIMIT), elevation, distance),
    target,
    fov: OVERVIEW_FOV,
  };
}

/** A section seen from the pitch side, high enough to read its shape. */
export function sectionPose(spec: StadiumSpec, sectorId: string, aspect: number): CameraPose {
  const frame = sectorFrame(spec, sectorId);
  const target = new Vector3(frame.centre.x, frame.centre.y, frame.centre.z);
  const fit = halfTangent(SECTION_FOV) * Math.min(aspect, 1.5);
  const distance = Math.max(48, (Math.max(frame.width, frame.depth) * 0.95) / fit);
  const azimuth = Math.atan2(frame.inward.z, frame.inward.x);
  return {
    position: around(target, azimuth, (34 * Math.PI) / 180, distance),
    target,
    fov: SECTION_FOV,
  };
}

/** What someone in the middle of the section sees when facing the stage. */
export function sectionViewPose(spec: StadiumSpec, sectorId: string, look: Look): CameraPose {
  const seat = representativeSeat(spec, sectorId);
  const position = new Vector3(seat.x, seat.y + EYE_HEIGHT, seat.z);
  const stage = new Vector3(spec.stage.x, spec.stage.height + spec.stage.screen.height / 2, 0);
  const forward = stage.sub(position);
  const side = new Vector3().crossVectors(forward, UP).normalize();
  forward.applyAxisAngle(UP, clamp(look.yaw, LOOK_YAW_LIMIT));
  forward.applyAxisAngle(side, clamp(look.pitch, LOOK_PITCH_LIMIT));
  return { position, target: forward.add(position), fov: VIEW_FOV };
}

/** Close and steep enough to tell the chairs of one section apart. */
export function seatsPose(
  spec: StadiumSpec,
  sectorId: string,
  aspect: number,
  view: { yaw: number; zoom: number; pan: Vector3 },
): CameraPose {
  const frame = sectorFrame(spec, sectorId);
  const target = new Vector3(frame.centre.x, frame.centre.y, frame.centre.z).add(view.pan);
  const half = halfTangent(SEATS_FOV);
  // Steep enough to see the floor between one row and the next.
  const elevation = (62 * Math.PI) / 180;
  // A narrow screen shows part of the section rather than tiny chairs: the rest is dragged in.
  const across = (frame.width * 0.62) / (half * Math.max(aspect, 1.4));
  const along = (Math.hypot(frame.depth, frame.rise) * 0.62) / half;
  const distance = Math.max(12, across, along) / view.zoom;
  const azimuth = Math.atan2(frame.inward.z, frame.inward.x) + clamp(view.yaw, SEATS_YAW_LIMIT);
  return { position: around(target, azimuth, elevation, distance), target, fov: SEATS_FOV };
}

/** A camera move that climbs on the way, so it never cuts through the stands. */
export function flightPose(from: CameraPose, to: CameraPose, amount: number): CameraPose {
  const pose = mixPoses(from, to, amount);
  const span = from.position.distanceTo(to.position);
  pose.position.y += Math.sin(Math.PI * amount) * Math.min(45, span * 0.22);
  return pose;
}

export function easeInOut(progress: number): number {
  return progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
}
