import { InjectionToken } from '@angular/core';
import { BufferAttribute, BufferGeometry, Group, Mesh, Object3D, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/** The files of a venue's 3D model. Both reject when they cannot be read. */
export interface VenueModels {
  venue(model: string): Promise<Group>;
  /** The seat that is instanced when a section is opened; only fetched then. */
  chair(model: string): Promise<BufferGeometry>;
  dispose(): void;
}

export type VenueModelsFactory = (renderer: WebGLRenderer) => VenueModels;

export function modelUrl(model: string, file: 'venue' | 'chair', revision: number): string {
  // The revision busts the cache of a model that was rebuilt.
  return `venues/${encodeURIComponent(model)}/${file}.glb?v=${revision}`;
}

/**
 * The geometry of the first mesh, in metres. Compressed models keep positions as small
 * integers and put the scale on the node, which instancing would otherwise lose.
 */
export function meshGeometry(root: Object3D): BufferGeometry {
  root.updateMatrixWorld(true);
  let mesh: Mesh | null = null;
  root.traverse((object) => {
    mesh ??= (object as Partial<Mesh>).isMesh ? (object as Mesh) : null;
  });
  if (!mesh) {
    throw new Error('The model has no mesh');
  }
  const found: Mesh = mesh;
  const geometry = found.geometry.clone();
  const packed = geometry.getAttribute('position');
  const positions = new Float32Array(packed.count * 3);
  for (let index = 0; index < packed.count; index++) {
    positions.set([packed.getX(index), packed.getY(index), packed.getZ(index)], index * 3);
  }
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.applyMatrix4(found.matrixWorld);
  found.geometry.dispose();
  return geometry;
}

export function gltfVenueModels(renderer: WebGLRenderer, revision = 0): VenueModels {
  const ktx2 = new KTX2Loader().setTranscoderPath('basis/').detectSupport(renderer);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx2);
  const load = async (url: string) => (await loader.loadAsync(url)).scene;
  return {
    venue: (model) => load(modelUrl(model, 'venue', revision)),
    chair: async (model) => meshGeometry(await load(modelUrl(model, 'chair', revision))),
    dispose: () => void ktx2.dispose(),
  };
}

/** How the 3D view gets its models; tests replace it. */
export const VENUE_MODELS_LOADER = new InjectionToken<
  (renderer: WebGLRenderer, revision: number) => VenueModels
>('VENUE_MODELS_LOADER', { providedIn: 'root', factory: () => gltfVenueModels });
