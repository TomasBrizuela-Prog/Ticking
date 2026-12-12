import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { StadiumSpec } from '../../../../core/venue/venue-spec';
import { formatPrice } from '../../../../shared/price/format-price';
import { fromPrice, SectorSummary } from '../../sector-summaries';
import { NightPalette } from './night-palette';

export interface BoardContent {
  /** "stand_level", as in the mesh name `LED_<stand>_<level>`. */
  key: string;
  title: string;
  /** "desde $ 106.000", or "agotado" when nothing is left. */
  offer: string;
}

/** What every LED ribbon says, from the live prices and availability. */
export function boardContents(
  spec: StadiumSpec,
  summaries: readonly SectorSummary[],
): BoardContent[] {
  return spec.stands.flatMap((stand) =>
    spec.tiers.map((tier) => {
      const price = fromPrice(summaries, stand.id, tier.id);
      return {
        key: `${stand.id}_${tier.id}`,
        title: `${stand.name} ${tier.name.toLowerCase()}`,
        // Without any figures (the venue editor) the ribbon only names the stand.
        offer: !summaries.length ? '' : price === null ? 'agotado' : `desde ${formatPrice(price)}`,
      };
    }),
  );
}

export const BOARD_WIDTH = 1024;
export const BOARD_HEIGHT = 64;

function canvasTexture(width: number, height: number): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  // glTF texture coordinates start at the top of the image.
  texture.flipY = false;
  return texture;
}

/** One repeating stretch of a ribbon. */
export function boardTexture(): CanvasTexture {
  const texture = canvasTexture(BOARD_WIDTH, BOARD_HEIGHT);
  texture.wrapS = RepeatWrapping;
  return texture;
}

export function drawBoard(
  texture: CanvasTexture,
  content: BoardContent,
  palette: NightPalette,
): void {
  const context = (texture.image as HTMLCanvasElement).getContext('2d');
  if (!context) {
    return;
  }
  context.fillStyle = palette.led;
  context.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
  context.textBaseline = 'middle';
  context.font = `900 56px ${palette.user.displayFont}`;
  context.fillStyle = palette.ledText;
  const title = content.title.toUpperCase();
  const gap = 28;
  const titleWidth = context.measureText(title).width;
  context.font = `700 50px ${palette.user.displayFont}`;
  const offer = content.offer.toUpperCase();
  const width = titleWidth + gap + context.measureText(offer).width;
  const scale = Math.min(1, (BOARD_WIDTH - 80) / width);
  context.save();
  context.translate((BOARD_WIDTH - width * scale) / 2, BOARD_HEIGHT / 2);
  context.scale(scale, 1);
  context.font = `900 56px ${palette.user.displayFont}`;
  context.fillText(title, 0, 3);
  context.font = `700 50px ${palette.user.displayFont}`;
  context.fillStyle = palette.ledPrice;
  context.fillText(offer, titleWidth + gap, 3);
  context.restore();
  texture.needsUpdate = true;
}

/** The stage screens: the name of the show over a slow wash of light. */
export function screenTexture(title: string, palette: NightPalette): CanvasTexture {
  const texture = canvasTexture(512, 256);
  const context = (texture.image as HTMLCanvasElement).getContext('2d');
  if (context) {
    const wash = context.createLinearGradient(0, 0, 512, 256);
    wash.addColorStop(0, palette.led);
    wash.addColorStop(0.5, palette.screen);
    wash.addColorStop(1, palette.led);
    context.fillStyle = wash;
    context.fillRect(0, 0, 512, 256);
    context.fillStyle = palette.ledText;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = `900 92px ${palette.user.displayFont}`;
    context.fillText(title.toUpperCase(), 256, 132, 480);
    texture.needsUpdate = true;
  }
  return texture;
}
