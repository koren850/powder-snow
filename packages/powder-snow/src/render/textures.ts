/** Small pictures that are drawn once and then stamped many times: a soft dot and the grain of snow. */
import { channelsIn } from '../color';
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

/** A tile of fine dark and light specks. `shade` is given as #rrggbb. */
export function createGrain(shade: string): HTMLCanvasElement {
  const canvas = createCanvas(GRAIN_SIZE, GRAIN_SIZE);
  const context = canvas.getContext('2d')!;
  const random = createRandom(7);
  const image = context.createImageData(GRAIN_SIZE, GRAIN_SIZE); // drawing the specks one by one takes ten times as long
  const darkSpeck = channelsIn(shade)!;
  const lightSpeck = [255, 255, 255];
  for (let at = 0; at < image.data.length; at += 4) {
    if (random() > GRAIN_SHARE) continue;
    const dark = random() < 0.5;
    image.data.set(dark ? darkSpeck : lightSpeck, at);
    image.data[at + 3] = 255 * random() * (dark ? GRAIN_DARK : GRAIN_LIGHT);
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

export function createGrainPattern(shade: string): CanvasPattern {
  const grain = createGrain(shade);
  const pattern = grain.getContext('2d')!.createPattern(grain, 'repeat')!;
  pattern.setTransform(new DOMMatrix([GRAIN_SCALE, 0, 0, GRAIN_SCALE, 0, 0]));
  return pattern;
}
