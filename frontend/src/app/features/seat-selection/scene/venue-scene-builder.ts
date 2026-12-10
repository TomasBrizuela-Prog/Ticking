import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  Scene,
  Shape,
  Sprite,
  SpriteMaterial,
  Texture,
  Vector2,
  Vector3,
} from 'three';
import { Seat, TierGeometry, VenueLayout } from '../../../core/venue/venue-layout';
import { SeatStatus } from '../seat-selection.store';
import { ScenePalette } from './scene-palette';
import { holoSeatTexture, labelTexture, shadowTexture } from './textures';

const SEAT_HEIGHT = 3;
const ARC_STEP_DEGREES = 3;
const SLAB_STEPS = 24;

/** A built venue: the Three.js objects plus the few operations the view needs. */
export interface VenueScene {
  scene: Scene;
  /** Everything that moves during the intro. */
  model: Group;
  /** One instance per seat, in the order of layout.seats. */
  seats: InstancedMesh;
  /** `viewerSeatId` is the seat the camera sits in, or null in the general view. */
  setSeatStatuses(statuses: ReadonlyMap<string, SeatStatus>, viewerSeatId: string | null): void;
  /** Height progress (0 to 1) of every tier, used to raise them one by one. */
  setTierRise(progress: (tierOrder: number) => number): void;
  dispose(): void;
}

function arcOutline(tier: Extract<TierGeometry, { kind: 'arc' }>): Vector2[] {
  const point = (degrees: number, side: 1 | -1) => {
    const radians = (degrees * Math.PI) / 180;
    return new Vector2(
      Math.cos(radians) * (tier.radiusX + (side * tier.width) / 2),
      Math.sin(radians) * (tier.radiusZ + (side * tier.depth) / 2),
    );
  };
  const steps = Math.ceil((tier.to - tier.from) / ARC_STEP_DEGREES);
  const angles = Array.from(
    { length: steps + 1 },
    (_, index) => tier.from + ((tier.to - tier.from) * index) / steps,
  );
  return [
    ...angles.map((angle) => point(angle, 1)),
    ...[...angles].reverse().map((angle) => point(angle, -1)),
  ];
}

function slabOutline(tier: Extract<TierGeometry, { kind: 'slab' }>): Vector2[] {
  const half = tier.width / 2;
  const xs = Array.from(
    { length: SLAB_STEPS + 1 },
    (_, index) => -half + (tier.width * index) / SLAB_STEPS,
  );
  const z = (x: number, offset: number) => tier.z - tier.curve * (x / half) ** 2 + offset;
  return [
    ...xs.map((x) => new Vector2(x, z(x, tier.depth / 2))),
    ...[...xs].reverse().map((x) => new Vector2(x, z(x, -tier.depth / 2))),
  ];
}

/** Extrudes a floor outline (x, z) upwards from the ground. */
function extrude(outline: Vector2[], height: number): ExtrudeGeometry {
  const geometry = new ExtrudeGeometry(new Shape(outline), { depth: height, bevelEnabled: false });
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, height, 0);
  return geometry;
}

function buildTier(tier: TierGeometry, palette: ScenePalette): Group {
  const outline = tier.kind === 'arc' ? arcOutline(tier) : slabOutline(tier);
  const geometry = extrude(outline, tier.height);
  const color = palette.tiers[tier.order % palette.tiers.length];
  const group = new Group();
  group.add(
    new Mesh(geometry, new MeshLambertMaterial({ color })),
    new LineSegments(
      new EdgesGeometry(geometry, 30),
      new LineBasicMaterial({ color: palette.edge }),
    ),
  );
  return group;
}

function flatPlane(width: number, depth: number, texture: Texture): Mesh {
  const plane = new Mesh(
    new PlaneGeometry(width, depth),
    new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  plane.rotation.x = -Math.PI / 2;
  return plane;
}

function buildStage(layout: VenueLayout, palette: ScenePalette): Group {
  const { stage } = layout;
  const group = new Group();
  const isScreen = stage.kind === 'screen';
  const side = new MeshLambertMaterial({ color: isScreen ? palette.ink : palette.stageSide });
  const top = new MeshBasicMaterial({ color: palette.ink });
  const face = new MeshBasicMaterial({ color: isScreen ? palette.plaster : palette.ink });
  const box = new Mesh(new BoxGeometry(stage.width, stage.height, stage.depth), [
    side,
    side,
    top,
    side,
    isScreen ? face : side,
    side,
  ]);
  box.position.y = stage.height / 2;

  // The label runs along the longest side of the top face.
  const along = Math.max(stage.width, stage.depth);
  const label = flatPlane(
    along,
    along / 4,
    labelTexture(stage.label, palette.onDark, palette.displayFont),
  );
  if (stage.depth > stage.width) {
    label.rotation.z = Math.PI / 2;
  }
  if (isScreen) {
    // A screen is too thin to be labelled from above: write on its face.
    label.rotation.set(0, 0, 0);
    label.material = new MeshBasicMaterial({
      map: labelTexture(stage.label, palette.ink, palette.displayFont),
      transparent: true,
    });
    label.scale.setScalar(0.5);
    label.position.set(0, stage.height / 2, stage.depth / 2 + 1);
  } else {
    label.position.y = stage.height + 0.5;
  }

  group.add(box, label);
  group.position.set(stage.position.x, 0, stage.position.z);
  return group;
}

/** Standing area: a low volume with a dashed outline. */
function buildField(layout: VenueLayout, palette: ScenePalette): Group {
  const group = new Group();
  const field = layout.field;
  if (!field) {
    return group;
  }
  const floor = new Mesh(
    new CircleGeometry(1, 72),
    new MeshBasicMaterial({ color: palette.field }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.scale.set(field.radiusX, field.radiusZ, 1);
  floor.position.y = 2;

  const points = Array.from({ length: 121 }, (_, index) => {
    const angle = (index / 120) * Math.PI * 2;
    return new Vector3(Math.cos(angle) * field.radiusX, 3, Math.sin(angle) * field.radiusZ);
  });
  const outline = new Line(
    new BufferGeometry().setFromPoints(points),
    new LineDashedMaterial({ color: palette.fieldOutline, dashSize: 10, gapSize: 7 }),
  );
  outline.computeLineDistances();

  const label = flatPlane(
    field.radiusX * 0.8,
    field.radiusX * 0.2,
    labelTexture(field.label, palette.fieldLabel, palette.displayFont),
  );
  label.position.set(field.radiusX * 0.15, 4, 0);

  group.add(floor, outline, label);
  return group;
}

function disposeObject(scene: Scene): void {
  scene.traverse((object) => {
    const { geometry, material } = object as Partial<Mesh>;
    geometry?.dispose();
    const materials: Material[] = material ? [material].flat() : [];
    for (const entry of materials) {
      (entry as MeshBasicMaterial).map?.dispose();
      entry.dispose();
    }
    if (object instanceof InstancedMesh) {
      object.dispose();
    }
  });
}

/** Turns a generated layout into a Three.js scene. All venue logic lives in the generator. */
export function buildVenueScene(layout: VenueLayout, palette: ScenePalette): VenueScene {
  const scene = new Scene();
  const model = new Group();
  scene.add(model);
  scene.add(new HemisphereLight(palette.tiers[0], palette.shadow, 2.5));
  const sun = new DirectionalLight(palette.tiers[0], 0.9);
  sun.position.set(-300, 600, 250);
  scene.add(sun);

  const halfDepth = Math.max(...layout.seats.map((seat) => Math.abs(seat.position.z)));
  const shadow = flatPlane(layout.radius * 2.3, halfDepth * 2.7, shadowTexture(palette.shadow));
  shadow.position.y = -2;
  model.add(shadow, buildField(layout, palette), buildStage(layout, palette));

  const tiers = layout.tiers.map((tier) => {
    const group = buildTier(tier, palette);
    model.add(group);
    return { order: tier.order, group };
  });

  const seats = new InstancedMesh(
    new CylinderGeometry(layout.seatRadius, layout.seatRadius, SEAT_HEIGHT, 12),
    new MeshBasicMaterial(),
    layout.seats.length,
  );
  model.add(seats);

  const markers = new Group();
  // The user's seats show through the stands: they must never be lost behind the model.
  const markerMaterial = new SpriteMaterial({
    map: holoSeatTexture(palette),
    depthTest: false,
  });
  model.add(markers);

  let rise: (tierOrder: number) => number = () => 1;
  let statuses: ReadonlyMap<string, SeatStatus> = new Map();
  let viewerSeat: string | null = null;
  const colors: Record<SeatStatus, Color> = {
    available: new Color(palette.seatAvailable),
    sold: new Color(palette.seatSold),
    selected: new Color(palette.holoLilac),
  };

  const seatHeight = (seat: Seat) => seat.position.y * rise(seat.tierOrder) + SEAT_HEIGHT / 2;

  const placeSeats = () => {
    const matrix = new Matrix4();
    const rotation = new Quaternion();
    layout.seats.forEach((seat, index) => {
      // The viewer's own seat would cover the camera.
      const visible = rise(seat.tierOrder) > 0 && seat.id !== viewerSeat;
      // Up close, from a seat, full size discs would dominate the view.
      const base = viewerSeat === null ? 1 : 0.6;
      const size = !visible ? 0 : base * (statuses.get(seat.id) === 'selected' ? 1.3 : 1);
      matrix.compose(
        new Vector3(seat.position.x, seatHeight(seat), seat.position.z),
        rotation,
        new Vector3(size, 1, size),
      );
      seats.setMatrixAt(index, matrix);
    });
    seats.instanceMatrix.needsUpdate = true;
    // Raycasting uses the bounding sphere, which must follow the instances.
    seats.computeBoundingSphere();
  };

  return {
    scene,
    model,
    seats,
    setSeatStatuses(next, viewerSeatId) {
      statuses = next;
      viewerSeat = viewerSeatId;
      markers.clear();
      layout.seats.forEach((seat, index) => {
        const status = statuses.get(seat.id) ?? 'available';
        seats.setColorAt(index, colors[status]);
        // Seen from a seat, the neighbours' markers would fill the screen.
        if (status === 'selected' && viewerSeatId === null) {
          const marker = new Sprite(markerMaterial);
          marker.scale.setScalar(layout.seatRadius * 6);
          marker.renderOrder = 1;
          marker.position.set(seat.position.x, seatHeight(seat) + 6, seat.position.z);
          markers.add(marker);
        }
      });
      if (seats.instanceColor) {
        seats.instanceColor.needsUpdate = true;
      }
      placeSeats();
    },
    setTierRise(progress) {
      rise = progress;
      for (const tier of tiers) {
        const value = progress(tier.order);
        tier.group.visible = value > 0;
        tier.group.scale.y = Math.max(value, 0.001);
      }
      markers.visible = layout.tiers.every((tier) => progress(tier.order) >= 1);
      placeSeats();
    },
    dispose() {
      disposeObject(scene);
      markerMaterial.map?.dispose();
      markerMaterial.dispose();
    },
  };
}
