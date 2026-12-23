/** Draws flakes and crumbs. */
import { clamp } from '../math';
import { STEP, type Flakes, type Grains, type Settings } from '../model';
import { createCanvas } from './textures';
import type { Theme } from './theme';

// Flakes are drawn in three groups; larger ones look nearer, so they are more solid.
const GROUPS = [
  { upTo: 1.5, opacity: 0.55 },
  { upTo: 2, opacity: 0.72 },
  { upTo: Infinity, opacity: 0.86 },
] as const;
const ROUND_FROM = 1.6; // px across; a smaller square cannot be told from a dot
const EMOJI_SCALE = 6; // an emoji is this many times wider than the flake it replaces
const EMOJI_PICTURE = 64; // px
const SMALLEST_CRUMB = 1.2; // px across
const LARGEST_CRUMB = 5; // larger dots look like small balls

/** Where a particle is between steps: a little behind its position, along its speed. */
export function drawnAt(position: number, speed: number, alpha: number): number {
  return position - speed * STEP * (1 - alpha);
}

export function crumbSize(area: number): number {
  return clamp(2 * Math.sqrt(area / Math.PI), SMALLEST_CRUMB, LARGEST_CRUMB);
}

let emojiPicture: { text: string; canvas: HTMLCanvasElement } | null = null;

/** Text is slow to draw, so the emoji is drawn once and stamped. */
function pictureOf(text: string): HTMLCanvasElement {
  if (emojiPicture?.text === text) return emojiPicture.canvas;
  const canvas = createCanvas(EMOJI_PICTURE, EMOJI_PICTURE);
  const context = canvas.getContext('2d')!;
  context.font = `${EMOJI_PICTURE * 0.8}px sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, EMOJI_PICTURE / 2, EMOJI_PICTURE / 2, EMOJI_PICTURE);
  emojiPicture = { text, canvas };
  return canvas;
}

function drawDots(context: CanvasRenderingContext2D, flakes: Flakes, settings: Settings, alpha: number): void {
  let smallest = 0;
  for (const { upTo, opacity } of GROUPS) {
    context.globalAlpha = Math.min(1, opacity * settings.flakeOpacity);
    context.beginPath();
    for (let index = 0; index < flakes.count; index++) {
      const base = flakes.size[index]!;
      if (base < smallest || base >= upTo) continue;
      const size = base * settings.flakeSize;
      const x = drawnAt(flakes.x[index]!, flakes.vx[index]!, alpha);
      const y = drawnAt(flakes.y[index]!, flakes.vy[index]!, alpha);
      if (size < ROUND_FROM) {
        context.rect(x - size / 2, y - size / 2, size, size);
      } else {
        context.moveTo(x + size / 2, y);
        context.arc(x, y, size / 2, 0, 2 * Math.PI);
      }
    }
    context.fill();
    smallest = upTo;
  }
}

function drawEmoji(context: CanvasRenderingContext2D, flakes: Flakes, settings: Settings, alpha: number): void {
  const picture = pictureOf(settings.emoji);
  context.globalAlpha = Math.min(1, settings.flakeOpacity);
  for (let index = 0; index < flakes.count; index++) {
    const size = flakes.size[index]! * settings.flakeSize * EMOJI_SCALE;
    const x = drawnAt(flakes.x[index]!, flakes.vx[index]!, alpha);
    const y = drawnAt(flakes.y[index]!, flakes.vy[index]!, alpha);
    context.drawImage(picture, x - size / 2, y - size / 2, size, size);
  }
}

export function drawParticles(
  context: CanvasRenderingContext2D,
  flakes: Flakes,
  grains: Grains,
  theme: Theme,
  settings: Settings,
  alpha: number,
): void {
  context.save();
  context.fillStyle = theme.snow;
  context.beginPath();
  for (let index = 0; index < grains.count; index++) {
    const radius = crumbSize(grains.area[index]!) / 2;
    const x = drawnAt(grains.x[index]!, grains.vx[index]!, alpha);
    const y = drawnAt(grains.y[index]!, grains.vy[index]!, alpha);
    context.moveTo(x + radius, y);
    context.arc(x, y, radius, 0, 2 * Math.PI);
  }
  context.fill();
  // White crumbs need their soft edge too, or they vanish on a light page.
  if (theme.rim > 0) {
    context.globalAlpha = theme.rim;
    context.strokeStyle = theme.shade;
    context.lineWidth = 1;
    context.stroke();
  }
  context.fillStyle = theme.flake;
  if (settings.emoji) drawEmoji(context, flakes, settings, alpha);
  else drawDots(context, flakes, settings, alpha);
  context.restore();
}
