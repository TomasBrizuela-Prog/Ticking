// Compresses what Blender exports: quantized and meshopt packed geometry, KTX2 textures.

import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRTextureBasisu } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder, weld } from '@gltf-transform/functions';
import { encodeToKTX2 } from 'ktx2-encoder';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const TEXTURE_SIZE = 64;

/** One seat back as seen from the front: rounded top, a gap to each neighbour. */
function seatBackPixels() {
  const size = TEXTURE_SIZE;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const v = 1 - (y + 0.5) / size;
      const side = Math.abs(u - 0.5) / 0.4;
      const top = Math.max(0, v - 0.6) / 0.4;
      const inside = side <= 1 && side ** 4 + top ** 2 <= 1;
      // A lighter rim on top gives each seat its own edge.
      const shade = inside ? Math.round(185 + 70 * v * (1 - side * 0.5)) : 0;
      data.set([shade, shade, shade, inside ? 255 : 0], (y * size + x) * 4);
    }
  }
  return data;
}

async function seatTexture() {
  const pixels = seatBackPixels();
  return encodeToKTX2(new Uint8Array(1), {
    isUASTC: true,
    enableDebug: false,
    generateMipmap: true,
    needSupercompression: true,
    imageDecoder: async () => ({ width: TEXTURE_SIZE, height: TEXTURE_SIZE, data: pixels }),
  });
}

/** The scene is unlit (its light is baked), except the stage, which keeps its normals. */
function stripUnusedNormals(document) {
  for (const node of document.getRoot().listNodes()) {
    if (/^(STAGE|ROOF)_/.test(node.getName())) {
      continue;
    }
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      primitive.setAttribute('NORMAL', null);
    }
  }
}

async function addSeatTexture(document) {
  const seats = document.getRoot().listMaterials().filter((material) => material.getName().startsWith('seat'));
  if (seats.length === 0) {
    return;
  }
  document.createExtension(KHRTextureBasisu).setRequired(true);
  const texture = document
    .createTexture('seat-back')
    .setMimeType('image/ktx2')
    .setImage(await seatTexture());
  for (const material of seats) {
    material.setBaseColorTexture(texture).setAlphaMode('MASK').setAlphaCutoff(0.5);
  }
}

export async function optimize(input, output) {
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const document = await io.read(input);
  stripUnusedNormals(document);
  await addSeatTexture(document);
  await document.transform(
    // Names matter: the scene finds sections and materials by them.
    dedup({ keepUniqueNames: true }),
    weld(),
    prune({ keepAttributes: true, keepLeaves: true }),
    reorder({ encoder: MeshoptEncoder }),
    // Night colors are dark: 8 bits of linear color would band.
    quantize({ quantizePosition: 16, quantizeColor: 16, quantizeTexcoord: 16 }),
  );
  document
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await io.write(output, document);
}
