import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { Seat } from '../../../../core/venue/venue-layout';
import { StadiumSpec } from '../../../../core/venue/venue-spec';
import { SeatStatus } from '../../seat-selection.store';
import { NightPalette } from './night-palette';

/** A little narrower than their pitch, so each one reads apart from its neighbours. */
const CHAIR_SCALE = 0.95;
/** Yours stand out. */
const SELECTED_SCALE = 1.2;
/** Undoes the darkening of the shading baked into the chair. */
const SHADE_COMPENSATION = 1.35;

/** The chairs of one opened section. */
export interface Chairs {
  group: Group;
  /** Instance index to seat, for both meshes. */
  seatAt(mesh: InstancedMesh, instance: number): Seat | null;
  meshes: InstancedMesh[];
  setStatuses(statuses: ReadonlyMap<string, SeatStatus>): void;
  dispose(): void;
}

/** Yaw that turns a chair (facing +z) towards the pitch from its place on the ring. */
export function chairYaw(spec: StadiumSpec, x: number, z: number): number {
  const { radiusX, radiusZ, exponent } = spec.footprint;
  // Gradient of the superellipse halfway up the stands: close enough for every row.
  const grow = 25;
  const slope = (value: number, radius: number) =>
    (Math.sign(value) * Math.abs(value / radius) ** (exponent - 1)) / radius;
  return Math.atan2(-slope(x, radiusX + grow), -slope(z, radiusZ + grow));
}

/**
 * The chair geometry with the holographic gradient on its vertex colors, keeping the soft
 * shading baked into them. It is what tells the buyer's seats apart.
 */
function holographic(source: BufferGeometry, palette: NightPalette): BufferGeometry {
  const geometry = source.clone();
  const position = geometry.getAttribute('position');
  const shade = geometry.getAttribute('color');
  const stops = [palette.user.holoCyan, palette.user.holoLilac, palette.user.holoPeach].map(
    (color) => new Color(color),
  );
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const colors: number[] = [];
  const color = new Color();
  for (let index = 0; index < position.count; index++) {
    const x = (position.getX(index) - min.x) / (max.x - min.x || 1);
    const y = (position.getY(index) - min.y) / (max.y - min.y || 1);
    const amount = Math.min(1, Math.max(0, (x + y) / 2)) * 2;
    color.copy(stops[amount < 1 ? 0 : 1]).lerp(stops[amount < 1 ? 1 : 2], amount % 1);
    const light = shade ? 0.6 + 0.6 * shade.getX(index) : 1;
    colors.push(color.r * light, color.g * light, color.b * light);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

export function buildChairs(
  spec: StadiumSpec,
  seats: Seat[],
  chair: BufferGeometry,
  palette: NightPalette,
): Chairs {
  const mine = holographic(chair, palette);
  const plainMaterial = new MeshBasicMaterial({ vertexColors: true });
  plainMaterial.color.setScalar(SHADE_COMPENSATION);
  const plain = new InstancedMesh(chair, plainMaterial, seats.length);
  const owned = new InstancedMesh(
    mine,
    new MeshBasicMaterial({ vertexColors: true }),
    seats.length,
  );
  const group = new Group();
  group.add(plain, owned);
  const colors = {
    available: new Color(palette.user.seatAvailable),
    sold: new Color(palette.chairSold),
  };
  const up = new Vector3(0, 1, 0);
  const matrix = new Matrix4();
  const rotation = new Quaternion();

  const place = (mesh: InstancedMesh, index: number, size: number) => {
    const { position } = seats[index];
    rotation.setFromAxisAngle(up, chairYaw(spec, position.x, position.z));
    matrix.compose(
      new Vector3(position.x, position.y, position.z),
      rotation,
      new Vector3(size, size, size),
    );
    mesh.setMatrixAt(index, matrix);
  };

  return {
    group,
    meshes: [plain, owned],
    seatAt: (_, instance) => seats[instance] ?? null,
    setStatuses(statuses) {
      seats.forEach((seat, index) => {
        const status = statuses.get(seat.id) ?? 'available';
        const selected = status === 'selected';
        // Each seat shows in one of the two meshes and has no size in the other.
        place(plain, index, selected ? 0 : CHAIR_SCALE);
        place(owned, index, selected ? SELECTED_SCALE : 0);
        plain.setColorAt(index, colors[status === 'sold' ? 'sold' : 'available']);
      });
      for (const mesh of [plain, owned]) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
      if (plain.instanceColor) {
        plain.instanceColor.needsUpdate = true;
      }
    },
    dispose() {
      // The plain geometry belongs to whoever loaded the model.
      mine.dispose();
      for (const mesh of [plain, owned]) {
        (mesh.material as MeshBasicMaterial).dispose();
        mesh.dispose();
      }
    },
  };
}
