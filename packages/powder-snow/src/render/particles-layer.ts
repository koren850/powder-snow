/** Draws flakes and crumbs. */
import { PACKING, radiusForArea } from '../geometry';
import { clamp } from '../math';
import { GRAIN, STEP, type Flakes, type Grains, type Settings } from '../model';
import { createCanvas, createSoftDot } from './textures';
import type { Theme } from './theme';

// Flakes are drawn in three groups; larger ones look nearer, so they are more solid.
const GROUPS = [
  { upTo: 1.5, opacity: 0.55 },
  { upTo: 2, opacity: 0.72 },
  { upTo: Infinity, opacity: 0.86 },
] as const;
const ROUND_FROM = 1.6; // px across; a smaller square cannot be told from a dot
const EDGE_WIDTH = 0.6; // px of ring around a flake on a light page: under a device px it fades into the page
const EDGE_OPACITY = 0.75; // of the flake's own, so that the ring stays softer than the flake
const RINGED_BOOST = 1.25; // a ringed flake needs to be more solid: a light page gives it less to stand out from
const EMOJI_SCALE = 6; // an emoji is this many times wider than the flake it replaces
const EMOJI_PICTURE = 64; // px
const SMALLEST_CRUMB = 1.2; // px across
const LARGEST_CRUMB = 5; // larger dots look like small balls
const LUMP_SHARE = 0.12; // of crumbs are small irregular lumps; the rest is powder
const POWDER_SIZE = 0.55; // of a crumb's full size, for the smallest powder
const POWDER_SHARE = 0.75; // powder is finer than a lump carrying the same snow
const LUMP_CORNERS = 7;
const POWDER_CORNERS = 5; // the fewest that do not read as a block or a splinter on a sharp screen
const BATCH = 50; // crumbs per fill: one path of hundreds is several times slower to fill than a few small ones
// A burst's pieces are drawn as dense as the ball they were, so that it is seen to come apart and not to shrink.
const FINE_PACKING = 1; // as dense as lying snow: looser than a ball or a lump
const WIDEST_FINE = 7; // px
const LUMP_OUTLINE = 8;
const LUMP_UNEVEN = 0.36; // of its radius between the nearest and farthest corner
const CURVE_GAIN = 1.08; // curves pass inside their corners: this gives a lump back its area
const LUMP_SHADE_SIZE = 1.7; // of the lump's radius, across
const SHADE_OPACITY = 0.22; // at the middle of the shaded side of a lump
const PATCH_HEIGHT = 2; // half height of a patch, in radii of the ball that holds its snow
const PATCH_CORNERS = 7; // of its outline, between the two ends on the face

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

/** An irregular outline with the crumb's own turn and unevenness, sharp at any pixel density. */
export function traceCrumb(context: CanvasRenderingContext2D, x: number, y: number, area: number): void {
  const chance = chanceOf(area);
  const lump = chance < LUMP_SHARE;
  const powder = (POWDER_SIZE + (1 - POWDER_SIZE) * chanceOf(chance)) * POWDER_SHARE;
  const radius = (crumbSize(area) / 2) * (lump ? 1 : powder);
  const corners = lump ? LUMP_CORNERS : POWDER_CORNERS;
  for (let corner = 0; corner < corners; corner++) {
    const angle = (corner / corners + chance) * 2 * Math.PI;
    const reach = radius * (0.75 + 0.55 * chanceOf(chance + corner));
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

/** One path of the flakes whose size is from `smallest` up to `upTo`, each `grow` px wider than it is. */
function traceFlakes(
  context: CanvasRenderingContext2D,
  flakes: Flakes,
  settings: Settings,
  alpha: number,
  smallest: number,
  upTo: number,
  grow: number,
): void {
  context.beginPath();
  for (let index = 0; index < flakes.count; index++) {
    const base = flakes.size[index]!;
    if (base < smallest || base >= upTo) continue;
    const size = base * settings.flakeSize + grow;
    const x = drawnAt(flakes.x[index]!, flakes.vx[index]!, alpha);
    const y = drawnAt(flakes.y[index]!, flakes.vy[index]!, alpha);
    if (size < ROUND_FROM) {
      context.rect(x - size / 2, y - size / 2, size, size);
    } else {
      context.moveTo(x + size / 2, y);
      context.arc(x, y, size / 2, 0, 2 * Math.PI);
    }
  }
}

function drawDots(
  context: CanvasRenderingContext2D,
  flakes: Flakes,
  theme: Theme,
  settings: Settings,
  alpha: number,
): void {
  let smallest = 0;
  for (const { upTo, opacity } of GROUPS) {
    const solid = Math.min(1, opacity * settings.flakeOpacity * (theme.flakeEdge ? RINGED_BOOST : 1));
    if (theme.flakeEdge) {
      context.fillStyle = theme.flakeEdge;
      context.globalAlpha = solid * EDGE_OPACITY;
      traceFlakes(context, flakes, settings, alpha, smallest, upTo, 2 * EDGE_WIDTH);
      context.fill();
    }
    context.fillStyle = theme.flake;
    context.globalAlpha = solid;
    traceFlakes(context, flakes, settings, alpha, smallest, upTo, 0);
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

/** A closed outline of `corners` round (x, y), each at its own distance from the middle. */
function traceRagged(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  corners: number,
  chance: number,
  turn: number,
  uneven = 0.4,
): void {
  for (let corner = 0; corner < corners; corner++) {
    const angle = (corner / corners) * 2 * Math.PI + turn;
    const reach = radius * (1 - uneven / 2 + uneven * chanceOf(chance + corner));
    context[corner === 0 ? 'moveTo' : 'lineTo'](x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
  }
  context.closePath();
}

function traceGrain(context: CanvasRenderingContext2D, grains: Grains, i: number, alpha: number): void {
  const x = drawnAt(grains.x[i]!, grains.vx[i]!, alpha);
  const y = drawnAt(grains.y[i]!, grains.vy[i]!, alpha);
  const area = grains.area[i]!;
  if (grains.kind[i] === GRAIN.spray) {
    traceCrumb(context, x, y, area);
    return;
  }
  const chance = chanceOf(area);
  if (grains.kind[i] === GRAIN.lump) traceLump(context, x, y, area);
  else {
    const fine = clamp(Math.sqrt(area / (FINE_PACKING * Math.PI)), SMALLEST_CRUMB / 2, WIDEST_FINE / 2);
    traceRagged(context, x, y, fine, POWDER_CORNERS, chance, chance * 7 + x / 3);
  }
}

type Point = [number, number];

const between = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Curves past `points` from the middle of one side to the next, so that a ragged outline has no thorns. */
function traceSmooth(context: CanvasRenderingContext2D, start: Point, points: Point[], end: Point): void {
  context.moveTo(...start);
  points.forEach((point, i) => {
    const next = points[i + 1];
    context.quadraticCurveTo(...point, ...(next ? between(point, next) : end));
  });
  context.closePath();
}

/** A clod, turned by where it is: it tumbles in flight and rolls on the ground. Uneven, but with no corners. */
function traceLump(context: CanvasRenderingContext2D, x: number, y: number, area: number): void {
  const radius = radiusForArea(area);
  // Its bumps are its own, whatever it has shed; its size is what it still holds.
  const turn = (x + 0.4 * y) / (radius + 2);
  const points = Array.from({ length: LUMP_OUTLINE }, (_, corner): Point => {
    const angle = (corner / LUMP_OUTLINE) * 2 * Math.PI + turn;
    const reach = radius * (CURVE_GAIN - LUMP_UNEVEN / 2 + LUMP_UNEVEN * chanceOf(0.37 + corner));
    return [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach];
  });
  const start = between(points[LUMP_OUTLINE - 1]!, points[0]!);
  traceSmooth(context, start, points, start);
}

/** A flattened splash on an upright face, all of it outside the face so that it covers nothing of the element. */
function tracePatch(context: CanvasRenderingContext2D, x: number, y: number, side: number, area: number): void {
  const half = PATCH_HEIGHT * radiusForArea(area);
  const thick = area / PACKING / (1.5 * half); // the area of a half ellipse of that height and reach
  const chance = chanceOf(x + y - Math.round(y));
  const points = Array.from({ length: PATCH_CORNERS }, (_, corner): Point => {
    const height = (2 * (corner + 1)) / (PATCH_CORNERS + 1) - 1;
    const out = thick * Math.sqrt(1 - height * height) * (0.8 + 0.4 * chanceOf(chance + corner));
    return [x + side * out, y + height * half];
  });
  traceSmooth(context, [x, y - half], points, [x, y + half]);
}

function drawGrains(context: CanvasRenderingContext2D, grains: Grains, theme: Theme, alpha: number): void {
  // White crumbs need their soft edge too, or they vanish on a light page.
  const flush = () => {
    context.fill();
    if (theme.rim > 0) {
      context.globalAlpha = theme.rim;
      context.stroke();
      context.globalAlpha = 1;
    }
    context.beginPath();
  };
  context.fillStyle = theme.snow;
  context.strokeStyle = theme.shade;
  context.lineWidth = 1;
  context.beginPath();
  for (let i = 0; i < grains.count; i++) {
    if (grains.kind[i] === GRAIN.patch) {
      flush(); // alone, or a crumb over it that winds the other way would cut a hole
      tracePatch(context, grains.x[i]!, drawnAt(grains.y[i]!, grains.vy[i]!, alpha), grains.vx[i]!, grains.area[i]!);
      flush();
    } else {
      traceGrain(context, grains, i, alpha);
    }
    if ((i + 1) % BATCH === 0) flush();
  }
  flush();
  shadeLumps(context, grains, theme, alpha);
}

let shadeDot: { color: string; picture: HTMLCanvasElement } | null = null;

/** A soft darker lower right side, as on the balls, so that a lump has a body and is not a flat cut-out. */
function shadeLumps(context: CanvasRenderingContext2D, grains: Grains, theme: Theme, alpha: number): void {
  for (let i = 0; i < grains.count; i++) {
    const radius = radiusForArea(grains.area[i]!);
    if (grains.kind[i] !== GRAIN.lump || radius < 3) continue;
    if (shadeDot?.color !== theme.shade) shadeDot = { color: theme.shade, picture: createSoftDot(theme.shade) };
    const size = radius * LUMP_SHADE_SIZE;
    const x = drawnAt(grains.x[i]!, grains.vx[i]!, alpha) + radius * 0.2 - size / 2;
    const y = drawnAt(grains.y[i]!, grains.vy[i]!, alpha) + radius * 0.25 - size / 2;
    context.globalAlpha = SHADE_OPACITY;
    context.drawImage(shadeDot.picture, x, y, size, size);
  }
  context.globalAlpha = 1;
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
  if (grains.count > 0) drawGrains(context, grains, theme, alpha);
  // A plain symbol has no ring, so on a light page it takes the ring's colour.
  if (settings.emoji) drawEmoji(context, flakes, theme.flakeEdge || theme.flake, settings, alpha);
  else drawDots(context, flakes, theme, settings, alpha);
  context.restore();
}
