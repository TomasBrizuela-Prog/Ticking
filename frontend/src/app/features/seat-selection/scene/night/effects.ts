import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  ConeGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  Mesh,
  Object3D,
  Points,
  ShaderMaterial,
  SpotLight,
} from 'three';
import { Vec3 } from '../../../../core/venue/venue-layout';
import { StadiumSpec } from '../../../../core/venue/venue-spec';
import { NightPalette } from './night-palette';

/** The show's lights: what moves on the stage and over it. */
export interface StageLights {
  group: Group;
  /** Sweeps the beams; `seconds` 0 is the resting position. */
  update(seconds: number): void;
}

const BEAM_VERTEX = /* glsl */ `
  varying float vAlong;
  void main() {
    vAlong = uv.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BEAM_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  varying float vAlong;
  void main() {
    // Antialiasing samples past the edges: a negative base would give NaN, and bloom would
    // spread it over the whole frame.
    gl_FragColor = vec4(color, pow(clamp(vAlong, 0.0, 1.0), 2.2) * 0.16);
  }
`;

/** A beam faked with an additive cone that fades as it leaves the lamp. */
function beam(length: number, color: Color): Mesh {
  const geometry = new ConeGeometry(length * 0.075, length, 24, 1, true);
  // The tip of the cone is the lamp: move it to the origin.
  geometry.translate(0, -length / 2, 0);
  return new Mesh(
    geometry,
    new ShaderMaterial({
      uniforms: { color: { value: color } },
      vertexShader: BEAM_VERTEX,
      fragmentShader: BEAM_FRAGMENT,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
}

export function buildStageLights(
  spec: StadiumSpec,
  palette: NightPalette,
  beams: number,
): StageLights {
  const group = new Group();
  group.add(new HemisphereLight(palette.light, palette.ground, 0.7));
  const fill = new DirectionalLight(palette.light, 0.5);
  fill.position.set(60, 120, 30);
  group.add(fill);

  const { x, width, depth } = spec.stage;
  const top = spec.roof.height - 1.5;
  const front = x + width / 2;
  const spots = [-depth / 3, 0, depth / 3].map((z) => {
    const spot = new SpotLight(palette.beam, 900, 90, 0.5, 0.6, 1.4);
    spot.position.set(front, top, z);
    spot.target.position.set(front - 6, 0, z);
    group.add(spot, spot.target);
    return spot;
  });

  const cones: Object3D[] = Array.from({ length: beams }, (_, index) => {
    const cone = beam(90, new Color(index % 2 ? palette.beam : palette.light));
    cone.position.set(front - 1, top, -depth / 2 + (depth * (index + 0.5)) / beams);
    group.add(cone);
    return cone;
  });

  return {
    group,
    update(seconds) {
      cones.forEach((cone, index) => {
        const phase = seconds * 0.35 + index * 1.7;
        // Rotating a cone that hangs down: z tilts it towards the audience.
        cone.rotation.set(Math.sin(phase * 0.8) * 0.35, 0, 2.1 + Math.sin(phase) * 0.35);
      });
      spots.forEach((spot, index) => {
        spot.target.position.z = spot.position.z + Math.sin(seconds * 0.5 + index * 2) * 12;
      });
    },
  };
}

const CROWD_VERTEX = /* glsl */ `
  attribute float phase;
  uniform float time;
  uniform float scale;
  varying float vShine;
  void main() {
    vShine = 0.3 + 0.7 * pow(0.5 + 0.5 * sin(time * 1.6 + phase), 6.0);
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(scale / -view.z, 1.0, 5.0);
    gl_Position = projectionMatrix * view;
  }
`;

const CROWD_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  varying float vShine;
  void main() {
    float fade = 1.0 - smoothstep(0.2, 0.5, length(gl_PointCoord - 0.5));
    gl_FragColor = vec4(color, fade * vShine * 0.8);
  }
`;

export interface Crowd {
  points: Points;
  /** One light per sold place. */
  show(places: Vec3[]): void;
  update(seconds: number): void;
  /** Keeps the points the same size on screen when the viewport changes. */
  resize(height: number): void;
}

export function buildCrowd(palette: NightPalette): Crowd {
  const material = new ShaderMaterial({
    uniforms: {
      color: { value: new Color(palette.crowd) },
      time: { value: 0 },
      scale: { value: 300 },
    },
    vertexShader: CROWD_VERTEX,
    fragmentShader: CROWD_FRAGMENT,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const points = new Points(new BufferGeometry(), material);
  points.frustumCulled = false;
  return {
    points,
    show(places) {
      const geometry = new BufferGeometry();
      geometry.setAttribute(
        'position',
        new Float32BufferAttribute(
          places.flatMap((place) => [place.x, place.y + 1, place.z]),
          3,
        ),
      );
      geometry.setAttribute(
        'phase',
        // Spread by the golden angle, so neighbours never blink together.
        new Float32BufferAttribute(
          places.map((_, index) => (index * 2.399963) % 6.283),
          1,
        ),
      );
      points.geometry.dispose();
      points.geometry = geometry;
    },
    update(seconds) {
      material.uniforms['time'].value = seconds;
    },
    resize(height) {
      material.uniforms['scale'].value = height * 0.45;
    },
  };
}

/** Where the sold standing places shimmer: spread over the field, always in the same spots. */
export function fieldPlaces(spec: StadiumSpec, count: number): Vec3[] {
  const { radiusX, radiusZ } = spec.field;
  return Array.from({ length: count }, (_, index) => {
    const radius = Math.sqrt(((index * 0.618034) % 1) * 0.92);
    const angle = index * 2.399963;
    return {
      x: Math.cos(angle) * radiusX * radius,
      y: 0.6,
      z: Math.sin(angle) * radiusZ * radius,
    };
  });
}
