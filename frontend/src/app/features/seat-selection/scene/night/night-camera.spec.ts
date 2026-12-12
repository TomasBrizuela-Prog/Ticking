import { Vector3 } from 'three';
import seed from '../../../../../../../backend/src/main/resources/seed/venues.json';
import { StadiumSpec } from '../../../../core/venue/venue-spec';
import {
  EYE_HEIGHT,
  flightPose,
  OVERVIEW_YAW_LIMIT,
  overviewPose,
  seatsPose,
  sectionPose,
  sectionViewPose,
} from './night-camera';
import { representativeSeat, sectorFrame } from './stadium-frames';

const spec = seed.find((venue) => venue.id === 'monumental')!.spec as unknown as StadiumSpec;
const SECTOR = 'sanmartin-baja-inferior-b';
const STILL = { yaw: 0, pitch: 0 };

const angle = (a: Vector3, b: Vector3) => (a.angleTo(b) * 180) / Math.PI;

describe('night camera', () => {
  it('looks at the stage from eye height in the middle rows of the section', () => {
    const seat = representativeSeat(spec, SECTOR);
    const sector = spec.sectors.find((candidate) => candidate.id === SECTOR)!;

    const pose = sectionViewPose(spec, SECTOR, STILL);

    expect(pose.position.y).toBeCloseTo(seat.y + EYE_HEIGHT);
    expect(pose.position.x).toBeCloseTo(seat.x);
    expect(pose.position.z).toBeCloseTo(seat.z);
    // Halfway up: neither the front row nor the last one.
    expect(seat.y).toBeGreaterThan(spec.tiers[0].height + spec.tiers[0].rise);
    expect(seat.y).toBeLessThan(spec.tiers[0].height + spec.tiers[0].rise * sector.rowSeats.length);
    const toStage = new Vector3(spec.stage.x, pose.target.y, 0).sub(pose.position).setY(0);
    const looking = pose.target.clone().sub(pose.position).setY(0);
    expect(angle(looking, toStage)).toBeLessThan(0.01);
  });

  it('only lets the head turn so far', () => {
    const ahead = sectionViewPose(spec, SECTOR, STILL);
    const turned = sectionViewPose(spec, SECTOR, { yaw: 10, pitch: 0 });
    const direction = (pose: typeof ahead) => pose.target.clone().sub(pose.position).setY(0);

    expect(angle(direction(ahead), direction(turned))).toBeCloseTo(55, 0);
  });

  it('keeps the overview orbit limited', () => {
    const far = overviewPose(spec, { yaw: 10, pitch: 0 }, 1.6);
    const limit = overviewPose(spec, { yaw: OVERVIEW_YAW_LIMIT, pitch: 0 }, 1.6);

    expect(far.position.distanceTo(limit.position)).toBeLessThan(0.001);
  });

  it('flies to a section from the pitch side and above it', () => {
    const frame = sectorFrame(spec, SECTOR);

    const pose = sectionPose(spec, SECTOR, 1.6);

    // San Martín is on the +z side: the camera is between the section and the pitch.
    expect(pose.position.z).toBeLessThan(frame.centre.z);
    expect(pose.position.y).toBeGreaterThan(frame.centre.y);
  });

  it('gets closer to the chairs when zooming in', () => {
    const view = { yaw: 0, zoom: 1, pan: new Vector3() };

    const fitted = seatsPose(spec, SECTOR, 1.6, view);
    const zoomed = seatsPose(spec, SECTOR, 1.6, { ...view, zoom: 2 });

    expect(zoomed.position.distanceTo(zoomed.target)).toBeCloseTo(
      fitted.position.distanceTo(fitted.target) / 2,
    );
  });

  it('climbs during a flight and lands on the destination', () => {
    const from = overviewPose(spec, STILL, 1.6);
    const to = sectionPose(spec, SECTOR, 1.6);
    const straight = from.position.clone().lerp(to.position, 0.5);

    expect(flightPose(from, to, 0.5).position.y).toBeGreaterThan(straight.y);
    expect(flightPose(from, to, 1).position.distanceTo(to.position)).toBeLessThan(0.001);
  });
});
