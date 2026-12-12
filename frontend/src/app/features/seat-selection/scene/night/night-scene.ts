import {
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  Scene,
  Sprite,
  SpriteMaterial,
  Texture,
  TubeGeometry,
  Vector3,
} from 'three';
import { Vec3 } from '../../../../core/venue/venue-layout';
import { StadiumSpec } from '../../../../core/venue/venue-spec';
import { holoSeatTexture } from '../textures';
import { buildCrowd, buildStageLights, Crowd, StageLights } from './effects';
import { NightPalette } from './night-palette';
import {
  BoardContent,
  boardTexture,
  drawBoard,
  BOARD_WIDTH,
  BOARD_HEIGHT,
  screenTexture,
} from './signage';
import { sectionIdOf } from './section-picking';
import { findSector, sectorOutline } from './stadium-frames';

/** How much the baked light of a highlighted section is multiplied, per channel. */
const HIGHLIGHT_GAIN = 3.2;
/** Above 1 so that the bloom pass picks it up. */
const LED_GAIN = 1.08;
const BOARD_HEIGHTS: Record<string, number> = { baja: 1.45, media: 2.8, alta: 2.7 };
const BOARD_LENGTH = 130;

/** The venue at night: the loaded model dressed with the show. */
export interface NightScene {
  scene: Scene;
  /** What a ray can hit to find a section. */
  pickable: Object3D[];
  setBoards(contents: BoardContent[]): void;
  setShow(title: string): void;
  highlight(sectorId: string | null): void;
  /** Turns the house lights on over one section, to seat it with chairs. */
  openSection(sectorId: string | null): void;
  setCrowd(places: Vec3[]): void;
  setMine(places: Vec3[]): void;
  update(seconds: number, scroll: boolean): void;
  resize(height: number): void;
  /** Redraws the signs, once the web font is ready. */
  redraw(): void;
  dispose(): void;
}

interface Section {
  concrete: Mesh[];
  seats: Mesh[];
  /** Its own materials, which highlighting tints even while the house lights are on. */
  materials: MeshBasicMaterial[];
}

function baked(name: string, map: Texture | null): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ vertexColors: true, name });
  if (name.startsWith('seat')) {
    material.map = map;
    material.alphaTest = 0.5;
    material.side = DoubleSide;
  }
  return material;
}

function namedAncestor(object: Object3D, prefix: RegExp): string | null {
  for (let current: Object3D | null = object; current; current = current.parent) {
    if (prefix.test(current.name)) {
      return current.name;
    }
  }
  return null;
}

export function buildNightScene(
  model: Group,
  spec: StadiumSpec,
  palette: NightPalette,
  beams: number,
): NightScene {
  const scene = new Scene();
  scene.background = new Color(palette.sky);
  scene.add(model);
  const lights: StageLights = buildStageLights(spec, palette, beams);
  const crowd: Crowd = buildCrowd(palette);
  scene.add(lights.group, crowd.points);

  const sections = new Map<string, Section>();
  const pickable: Object3D[] = [];
  const boards = new Map<string, { texture: CanvasTexture; content: BoardContent | null }>();
  const screens: MeshBasicMaterial[] = [];
  const owned: Material[] = [];
  const shared = new Map<string, MeshBasicMaterial>();
  let show = '';

  const meshes: Mesh[] = [];
  model.traverse((object) => {
    if ((object as Mesh).isMesh) {
      meshes.push(object as Mesh);
    }
  });

  for (const mesh of meshes) {
    const original = mesh.material as MeshBasicMaterial;
    const name = original.name;
    const map = original.map;
    original.dispose();
    const hit = sectionIdOf(mesh, spec.field.sectorId);
    const sectorId = hit === spec.field.sectorId ? null : hit;
    const board = namedAncestor(mesh, /^LED_/);
    if (sectorId) {
      // Each section has materials of its own, so it can be lit by itself.
      const material = baked(name, map);
      owned.push(material);
      mesh.material = material;
      const section = sections.get(sectorId) ?? { concrete: [], seats: [], materials: [] };
      section.materials.push(material);
      (name === 'seat' ? section.seats : section.concrete).push(mesh);
      sections.set(sectorId, section);
      pickable.push(mesh);
    } else if (board) {
      const [, stand, level] = board.split('_');
      const texture = boardTexture();
      texture.repeat.x =
        BOARD_LENGTH / ((BOARD_HEIGHTS[level] ?? 2) * (BOARD_WIDTH / BOARD_HEIGHT));
      const material = new MeshBasicMaterial({ map: texture, side: DoubleSide });
      material.color.setScalar(LED_GAIN);
      owned.push(material);
      mesh.material = material;
      boards.set(`${stand}_${level}`, { texture, content: null });
    } else if (namedAncestor(mesh, /^SCREEN_/)) {
      const material = new MeshBasicMaterial();
      screens.push(material);
      owned.push(material);
      mesh.material = material;
    } else if (namedAncestor(mesh, /^(STAGE|ROOF)_/)) {
      // The stage takes the moving lights instead of baked ones.
      const color = name === 'steel' ? palette.steel : palette.structure;
      const material = new MeshLambertMaterial({ color });
      owned.push(material);
      mesh.material = material;
    } else {
      let material = shared.get(name);
      if (!material) {
        material = baked(name, map);
        shared.set(name, material);
        owned.push(material);
      }
      mesh.material = material;
      if (hit === spec.field.sectorId) {
        pickable.push(mesh);
      }
    }
  }

  const houseLights = new MeshBasicMaterial({ color: palette.floorLit });
  const glow = new MeshBasicMaterial({ color: new Color(palette.glow).multiplyScalar(1.6) });
  owned.push(houseLights, glow);
  const outline = new Mesh(undefined, glow);
  outline.visible = false;
  scene.add(outline);

  const holo = new SpriteMaterial({
    map: holoSeatTexture(palette.user),
    depthTest: false,
    sizeAttenuation: false,
  });
  owned.push(holo);
  const mine = new Group();
  scene.add(mine);

  let lit: Section | null = null;
  let opened: { section: Section; materials: Material[] } | null = null;

  const tint = (section: Section, gain: Color) => {
    section.materials.forEach((material) => material.color.copy(gain));
  };
  const plain = new Color(1, 1, 1);
  const highlighted = new Color(palette.glow).multiplyScalar(HIGHLIGHT_GAIN);

  const redraw = () => {
    for (const { texture, content } of boards.values()) {
      if (content) {
        drawBoard(texture, content, palette);
      }
    }
    for (const material of screens) {
      material.map?.dispose();
      material.map = screenTexture(show, palette);
      material.needsUpdate = true;
    }
  };

  const showOutline = (sectorId: string | null) => {
    outline.geometry.dispose();
    outline.visible = false;
    if (!sectorId || !findSector(spec, sectorId)) {
      return;
    }
    const points = sectorOutline(spec, sectorId).map(
      (point) => new Vector3(point.x, point.y + 0.6, point.z),
    );
    const curve = new CatmullRomCurve3(points, true, 'catmullrom', 0);
    outline.geometry = new TubeGeometry(curve, points.length * 6, 0.35, 6, true);
    outline.visible = true;
  };

  return {
    scene,
    pickable,
    setBoards(contents) {
      for (const content of contents) {
        const board = boards.get(content.key);
        if (board) {
          board.content = content;
          drawBoard(board.texture, content, palette);
        }
      }
    },
    setShow(title) {
      show = title;
      redraw();
    },
    highlight(sectorId) {
      if (lit) {
        tint(lit, plain);
      }
      lit = sectorId ? (sections.get(sectorId) ?? null) : null;
      // The section being seated already has its house lights.
      if (lit && lit !== opened?.section) {
        tint(lit, highlighted);
      }
      showOutline(sectorId);
    },
    openSection(sectorId) {
      if (opened) {
        opened.section.concrete.forEach(
          (mesh, index) => (mesh.material = opened!.materials[index]),
        );
        opened.section.seats.forEach((mesh) => (mesh.visible = true));
        opened = null;
      }
      const section = sectorId ? sections.get(sectorId) : undefined;
      if (section) {
        tint(section, plain);
        opened = { section, materials: section.concrete.map((mesh) => mesh.material as Material) };
        section.concrete.forEach((mesh) => (mesh.material = houseLights));
        // The real chairs take the place of the painted rows.
        section.seats.forEach((mesh) => (mesh.visible = false));
      }
    },
    setCrowd: (places) => crowd.show(places),
    setMine(places) {
      mine.clear();
      for (const place of places) {
        const marker = new Sprite(holo);
        marker.position.set(place.x, place.y + 1.4, place.z);
        marker.scale.setScalar(0.028);
        marker.renderOrder = 2;
        mine.add(marker);
      }
    },
    update(seconds, scroll) {
      lights.update(seconds);
      crowd.update(seconds);
      if (scroll) {
        for (const { texture } of boards.values()) {
          texture.offset.x = (seconds * 0.025) % 1;
        }
      }
    },
    resize: (height) => crowd.resize(height),
    redraw,
    dispose() {
      scene.traverse((object) => {
        (object as Partial<Mesh>).geometry?.dispose();
      });
      owned.forEach((material) => {
        (material as MeshBasicMaterial).map?.dispose();
        material.dispose();
      });
      lights.group.traverse((object) => {
        ((object as Partial<Mesh>).material as Material | undefined)?.dispose();
      });
      (crowd.points.material as Material).dispose();
      boards.forEach(({ texture }) => texture.dispose());
    },
  };
}
