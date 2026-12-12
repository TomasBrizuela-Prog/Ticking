export type Quality = 'high' | 'medium' | 'low';

export interface DeviceTraits {
  cores: number;
  /** In gigabytes; browsers that hide it report nothing. */
  memory?: number;
  coarsePointer: boolean;
  maxTextureSize: number;
  /** Name of the graphics driver, when the browser gives it. */
  renderer: string;
}

export interface QualitySettings {
  maxPixelRatio: number;
  bloom: boolean;
  beams: number;
  /** Frames per second of the idle motion; 0 leaves the scene still. */
  idleFps: number;
  ledScroll: boolean;
}

export const QUALITY: Record<Quality, QualitySettings> = {
  high: { maxPixelRatio: 2, bloom: true, beams: 8, idleFps: 60, ledScroll: true },
  medium: { maxPixelRatio: 1.5, bloom: true, beams: 6, idleFps: 30, ledScroll: true },
  low: { maxPixelRatio: 1, bloom: false, beams: 4, idleFps: 0, ledScroll: false },
};

const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i;

/** A quick guess from what the browser tells; nothing is benchmarked. */
export function pickQuality(traits: DeviceTraits): Quality {
  const { cores, memory = 8, coarsePointer, maxTextureSize, renderer } = traits;
  if (SOFTWARE.test(renderer) || cores <= 2 || memory <= 2 || maxTextureSize < 4096) {
    return 'low';
  }
  if (coarsePointer || cores <= 4 || memory <= 4) {
    return 'medium';
  }
  return 'high';
}

export function readDeviceTraits(context: WebGL2RenderingContext | WebGLRenderingContext) {
  const info = context.getExtension('WEBGL_debug_renderer_info');
  return {
    cores: navigator.hardwareConcurrency ?? 4,
    memory: (navigator as { deviceMemory?: number }).deviceMemory,
    coarsePointer: window.matchMedia?.('(pointer: coarse)').matches ?? false,
    maxTextureSize: context.getParameter(context.MAX_TEXTURE_SIZE) as number,
    renderer: info ? String(context.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '',
  } satisfies DeviceTraits;
}
