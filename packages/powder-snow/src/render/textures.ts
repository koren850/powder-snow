/** Small pictures that are drawn once and then stamped many times: a soft dot and the grain of snow. */
import { createRandom } from '../math';

const DOT_SIZE = 64; // px; soft shapes have no detail, so a small picture scales up well
const GRAIN_SIZE = 256; // specks; large enough that the repeat is not noticed
const GRAIN_SCALE = 0.5; // CSS px per speck, so the grain stays fine on a sharp screen
export const GRAIN_TILE = GRAIN_SIZE * GRAIN_SCALE; // px that one tile covers
const GRAIN_SHARE = 0.4; // of specks are not blank
const GRAIN_DARK = 0.16; // strongest dark speck
const GRAIN_LIGHT = 0.4; // strongest light speck

export function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return canvas;
}

/** The red, green and blue of any CSS colour. */
export function rgbOf(color: string): readonly number[] {
  const context = createCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3));
}

/** A round spot of `color` that fades to nothing at its edge. */
export function createSoftDot(color: string): HTMLCanvasElement {
  const canvas = createCanvas(DOT_SIZE, DOT_SIZE);
  const context = canvas.getContext('2d')!;
  const half = DOT_SIZE / 2;
  context.fillStyle = color;
  context.fillRect(0, 0, DOT_SIZE, DOT_SIZE);
  // Any CSS colour works this way: the gradient only decides how much of it stays.
  const fade = context.createRadialGradient(half, half, 0, half, half, half);
  fade.addColorStop(0, 'rgba(0,0,0,1)');
  fade.addColorStop(0.5, 'rgba(0,0,0,0.6)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  context.globalCompositeOperation = 'destination-in';
  context.fillStyle = fade;
  context.fillRect(0, 0, DOT_SIZE, DOT_SIZE);
  return canvas;
}

/** A tile of fine dark and light specks. */
export function createGrain(shade: string): HTMLCanvasElement {
  const canvas = createCanvas(GRAIN_SIZE, GRAIN_SIZE);
  const context = canvas.getContext('2d')!;
  const random = createRandom(7);
  for (let y = 0; y < GRAIN_SIZE; y++) {
    for (let x = 0; x < GRAIN_SIZE; x++) {
      if (random() > GRAIN_SHARE) continue;
      const dark = random() < 0.5;
      context.fillStyle = dark ? shade : '#ffffff';
      context.globalAlpha = random() * (dark ? GRAIN_DARK : GRAIN_LIGHT);
      context.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

export function createGrainPattern(context: CanvasRenderingContext2D, shade: string): CanvasPattern {
  const pattern = context.createPattern(createGrain(shade), 'repeat')!;
  pattern.setTransform(new DOMMatrix([GRAIN_SCALE, 0, 0, GRAIN_SCALE, 0, 0]));
  return pattern;
}
