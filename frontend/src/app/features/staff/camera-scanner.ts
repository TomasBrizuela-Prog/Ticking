import { InjectionToken } from '@angular/core';

export interface CameraScan {
  stop(): void;
}

/** Starts reading QR codes from the rear camera into the given video element. */
export type CameraScanner = (
  video: HTMLVideoElement,
  onCode: (code: string) => void,
) => Promise<CameraScan>;

const SCAN_INTERVAL_MS = 250;

const startCameraScan: CameraScanner = async (video, onCode) => {
  // Loaded on demand: only door staff need the decoder.
  const { BarcodeDetector, prepareZXingModule } = await import('barcode-detector/ponyfill');
  // The decoder is served by the app itself instead of a public CDN.
  prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) =>
        path.endsWith('.wasm') ? new URL(`wasm/${path}`, document.baseURI).href : prefix + path,
    },
  });
  const detector = new BarcodeDetector({ formats: ['qr_code'] });
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'environment' },
    audio: false,
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    stream.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
  };
  const read = async () => {
    // A frame that cannot be decoded is skipped; the next one is tried.
    const codes = await detector.detect(video).catch(() => []);
    if (stopped) {
      return;
    }
    if (codes[0]) {
      onCode(codes[0].rawValue);
    }
    timer = setTimeout(read, SCAN_INTERVAL_MS);
  };
  try {
    video.srcObject = stream;
    await video.play();
  } catch (error) {
    stop();
    throw error;
  }
  void read();
  return { stop };
};

export const CAMERA_SCANNER = new InjectionToken<CameraScanner>('CameraScanner', {
  providedIn: 'root',
  factory: () => startCameraScan,
});
