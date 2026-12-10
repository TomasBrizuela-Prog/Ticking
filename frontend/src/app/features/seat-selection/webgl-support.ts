import { InjectionToken } from '@angular/core';

function detectWebGl(): boolean {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

export const WEBGL_AVAILABLE = new InjectionToken<boolean>('WebGlAvailable', {
  providedIn: 'root',
  factory: detectWebGl,
});
