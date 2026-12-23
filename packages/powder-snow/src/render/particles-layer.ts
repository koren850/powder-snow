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
const LUMP_SHARE = 0.12; // of crumbs are small irregular lumps; the rest is powder
const POWDER_SIZE = 0.55; // of a crumb's full size, for the smallest powder
const LUMP_CORNERS = 5;

/** Where a particle is between steps: a little behind its position, along its speed. */
export function drawnAt(position: number, speed: number, alpha: number): number {
  return position - speed * STEP * (1 - alpha);
}

export function crumbSize(area: number): number {
  return clamp(2 * Math.sqrt(area / Math.PI), SMALLEST_CRUMB, LARGEST_CRUMB);
}

/** A fixed number 0..1 for a crumb, taken from its snow: its place in the store changes, this does not. */
function chanceOf(area: number): number {
  return (area * 7919.37) % 1;
}

function traceCrumb(context: CanvasRenderingContext2D, x: number, y: number, area: number): void {
  const chance = chanceOf(area);
  const size = crumbSize(area);
  if (chance >= LUMP_SHARE) {
    const across = size * (POWDER_SIZE + (1 - POWDER_SIZE) * chanceOf(chance)) * 0.7;
    context.rect(x - across / 2, y - across / 2, across, across);
    return;
  }
  for (let corner = 0; corner < LUMP_CORNERS; corner++) {
    const angle = (corner / LUMP_CORNERS + chance) * 2 * Math.PI;
    const reach = (size / 2) * (0.7 + 0.8 * chanceOf(chance + corner));
    context[corner === 0 ? 'moveTo' : 'lineTo'](x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
  }
  context.closePath();
}

let emojiPicture: { text: string; color: string; canvas: HTMLCanvasElement } | null = null;

/** Text is slow to draw, so the emoji is drawn once and stamped. */
function pictureOf(text: string, color: string): HTMLCanvasElement {
  if (emojiPicture?.text === text && emojiPicture.color === color) return emojiPicture.canvas;
  const canvas = createCanvas(EMOJI_PICTURE, EMOJI_PICTURE);
  const context = canvas.getContext('2d')!;
  context.font = `${EMOJI_PICTURE * 0.8}px sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  // Letters and plain symbols take this colour, or they would be black and unseen on a dark page.
  context.fillStyle = color;
  context.fillText(text, EMOJI_PICTURE / 2, EMOJI_PICTURE / 2, EMOJI_PICTURE);
  emojiPicture = { text, color, canvas };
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

function drawEmoji(
  context: CanvasRenderingContext2D,
  flakes: Flakes,
  color: string,
  settings: Settings,
  alpha: number,
): void {
  const picture = pictureOf(settings.emoji, color);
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
    const x = drawnAt(grains.x[index]!, grains.vx[index]!, alpha);
    const y = drawnAt(grains.y[index]!, grains.vy[index]!, alpha);
    traceCrumb(context, x, y, grains.area[index]!);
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
  if (settings.emoji) drawEmoji(context, flakes, theme.flake, settings, alpha);
  else drawDots(context, flakes, settings, alpha);
  context.restore();
}
