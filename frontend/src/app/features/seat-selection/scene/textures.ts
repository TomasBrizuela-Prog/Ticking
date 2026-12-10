import { CanvasTexture, SRGBColorSpace } from 'three';
import { ScenePalette } from './scene-palette';

function canvasTexture(
  width: number,
  height: number,
  draw: (context: CanvasRenderingContext2D) => void,
): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (context) {
    draw(context);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** Signage text on a transparent background, 4:1. */
export function labelTexture(text: string, color: string, font: string): CanvasTexture {
  return canvasTexture(512, 128, (context) => {
    context.font = `900 96px ${font}`;
    context.fillStyle = color;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text.toUpperCase(), 256, 70, 500);
  });
}

/** Soft elliptical contact shadow under the model. */
export function shadowTexture(color: string): CanvasTexture {
  return canvasTexture(256, 256, (context) => {
    // A blurred disc: gradients towards "transparent" would leave a grey fringe.
    context.filter = 'blur(14px)';
    context.fillStyle = color;
    context.beginPath();
    context.arc(128, 128, 96, 0, Math.PI * 2);
    context.fill();
  });
}

/** The user's seat: iridescent disc with an ink outline and a soft lilac glow. */
export function holoSeatTexture(palette: ScenePalette): CanvasTexture {
  return canvasTexture(128, 128, (context) => {
    context.globalAlpha = 0.35;
    context.fillStyle = palette.holoLilac;
    context.beginPath();
    context.arc(64, 64, 62, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;

    const gradient = context.createLinearGradient(32, 32, 96, 96);
    gradient.addColorStop(0, palette.holoCyan);
    gradient.addColorStop(0.5, palette.holoLilac);
    gradient.addColorStop(1, palette.holoPeach);
    context.fillStyle = gradient;
    context.strokeStyle = palette.ink;
    context.lineWidth = 8;
    context.beginPath();
    context.arc(64, 64, 38, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  });
}
