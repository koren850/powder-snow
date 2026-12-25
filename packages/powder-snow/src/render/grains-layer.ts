/** Draws snow in flight: crumbs, lumps and the patches that cling to a wall. */
import { PACKING, radiusForArea, radiusOfPiece } from '../geometry';
import { chanceOf, clamp } from '../math';
import { GRAIN, type Grains } from '../model';
import type { Theme } from './theme';

const SMALLEST_CRUMB = 1.2; // px across
const LARGEST_CRUMB = 5; // larger dots look like small balls
const LUMP_SHARE = 0.12; // of crumbs are small irregular lumps; the rest is powder
const POWDER_SIZE = 0.55; // of a crumb's full size, for the smallest powder
const POWDER_SHARE = 0.75; // powder is finer than a lump carrying the same snow
const LUMP_CORNERS = 7;
const POWDER_CORNERS = 5; // the fewest that do not read as a block or a splinter on a sharp screen
const BATCH = 50; // crumbs per fill: one path of hundreds is several times slower to fill than a few small ones
const ROUNDED_FROM = 1.5; // px of radius; a smaller piece shows no corners to round
const LUMP_OUTLINE = 8;
const FINE_OUTLINE = 6;
const LUMP_BUMPS = 0.37; // which bumps: any number will do
const LUMP_UNEVEN = 0.36; // of its radius between the nearest and farthest corner
const CURVE_GAIN = 1.08; // curves pass inside their corners: this gives a lump back its area
const LUMP_SHADE_SIZE = 1.7; // of the lump's radius, across
const GRAINED_FROM = 6; // px of radius from which a lump looks smooth without the grain of the snow around it
const SHADE_OPACITY = 0.22; // at the middle of the shaded side of a lump
const PATCH_HEIGHT = 2; // half height of a patch, in radii of the ball that holds its snow
const PATCH_CORNERS = 7; // of its outline, between the two ends on the face

/** Where a grain is between its last two steps. */
function between(before: number, now: number, alpha: number): number {
  return before + (now - before) * alpha;
}

export function crumbSize(area: number): number {
  return clamp(2 * Math.sqrt(area / Math.PI), SMALLEST_CRUMB, LARGEST_CRUMB);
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
  const x = between(grains.previousX[i]!, grains.x[i]!, alpha);
  const y = between(grains.previousY[i]!, grains.y[i]!, alpha);
  const area = grains.area[i]!;
  if (grains.kind[i] === GRAIN.spray) {
    traceCrumb(context, x, y, area);
    return;
  }
  // As dense as it will lie, so that a ball is seen to come apart into what then lies there.
  const radius = Math.max(SMALLEST_CRUMB / 2, radiusOfPiece(area));
  const turn = grains.turn[i]!;
  if (radius < ROUNDED_FROM) traceRagged(context, x, y, radius, POWDER_CORNERS, chanceOf(area), turn);
  else traceRounded(context, x, y, radius, FINE_OUTLINE, chanceOf(area), turn);
}

type Point = [number, number];

const middle = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Curves past `points` from the middle of one side to the next, so that a ragged outline has no thorns. */
function traceSmooth(context: CanvasRenderingContext2D, start: Point, points: Point[], end: Point): void {
  context.moveTo(...start);
  points.forEach((point, i) => {
    const next = points[i + 1];
    context.quadraticCurveTo(...point, ...(next ? middle(point, next) : end));
  });
  context.closePath();
}

/** An uneven piece of snow with no corners. `chance` is what tells its bumps from those of others. */
function traceRounded(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  corners: number,
  chance: number,
  turn: number,
): void {
  const points = Array.from({ length: corners }, (_, corner): Point => {
    const angle = (corner / corners) * 2 * Math.PI + turn;
    const reach = radius * (CURVE_GAIN - LUMP_UNEVEN / 2 + LUMP_UNEVEN * chanceOf(chance + corner));
    return [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach];
  });
  const start = middle(points[corners - 1]!, points[0]!);
  traceSmooth(context, start, points, start);
}

/** A flattened splash on an upright face, all of it outside the face so that it covers nothing of the element. */
function tracePatch(context: CanvasRenderingContext2D, x: number, y: number, side: number, area: number): void {
  const half = PATCH_HEIGHT * radiusForArea(area);
  const thick = area / PACKING / (1.5 * half); // the area of a half ellipse of that height and reach
  const chance = chanceOf(area); // not from its place, or its outline would run as it slides
  const points = Array.from({ length: PATCH_CORNERS }, (_, corner): Point => {
    const height = (2 * (corner + 1)) / (PATCH_CORNERS + 1) - 1;
    const out = thick * Math.sqrt(1 - height * height) * (0.8 + 0.4 * chanceOf(chance + corner));
    return [x + side * out, y + height * half];
  });
  traceSmooth(context, [x, y - half], points, [x, y + half]);
}

const isLump = (grains: Grains, i: number): boolean => grains.kind[i] === GRAIN.lump || grains.kind[i] === GRAIN.lying;

/** Fills the path so far and starts the next. White crumbs need their soft edge too, or they vanish on a light page. */
function flushSnow(context: CanvasRenderingContext2D, theme: Theme): void {
  context.fill();
  if (theme.rim > 0) {
    context.globalAlpha = theme.rim;
    context.stroke();
    context.globalAlpha = 1;
  }
  context.beginPath();
}

function startSnow(context: CanvasRenderingContext2D, theme: Theme): void {
  context.fillStyle = theme.snow;
  context.strokeStyle = theme.shade;
  context.lineWidth = 1;
  context.beginPath();
}

export function drawGrains(context: CanvasRenderingContext2D, grains: Grains, theme: Theme, alpha: number): void {
  const flush = () => flushSnow(context, theme);
  startSnow(context, theme);
  for (let i = 0; i < grains.count; i++) {
    if (grains.kind[i] === GRAIN.patch) {
      flush(); // alone, or a crumb over it that winds the other way would cut a hole
      tracePatch(
        context,
        grains.x[i]!,
        between(grains.previousY[i]!, grains.y[i]!, alpha),
        grains.vx[i]!,
        grains.area[i]!,
      );
      flush();
    } else if (!isLump(grains, i)) {
      traceGrain(context, grains, i, alpha);
    }
    if ((i + 1) % BATCH === 0) flush();
  }
  flush();
}

/** Draws lumps. Before the snow, so that it covers the part of them that is in it, and at last all of them. */
export function drawLumps(
  context: CanvasRenderingContext2D,
  grains: Grains,
  theme: Theme,
  dot: () => HTMLCanvasElement,
  grain: () => CanvasPattern,
  alpha: number,
): void {
  context.save();
  startSnow(context, theme);
  for (let i = 0; i < grains.count; i++) {
    if (!isLump(grains, i)) continue;
    const x = between(grains.previousX[i]!, grains.x[i]!, alpha);
    const y = between(grains.previousY[i]!, grains.y[i]!, alpha);
    const radius = radiusOfPiece(grains.area[i]!);
    // Bumps that go with its snow would change as it slumps.
    traceRounded(context, x, y, radius, LUMP_OUTLINE, LUMP_BUMPS, grains.turn[i]!);
    flushSnow(context, theme);
    if (radius >= GRAINED_FROM) grainLump(context, x, y, radius, grains.turn[i]!, grain());
    shadeLump(context, x, y, radius, dot());
  }
  context.restore();
}

/** The grain of the snow, which turns with the lump. */
function grainLump(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  turn: number,
  grain: CanvasPattern,
): void {
  context.save();
  context.translate(x, y);
  context.rotate(turn);
  traceRounded(context, 0, 0, radius, LUMP_OUTLINE, LUMP_BUMPS, 0);
  context.fillStyle = grain;
  context.fill();
  context.restore();
  context.beginPath();
}

/** A soft darker lower right side, as on the balls, so that a lump has a body and is not a flat cut-out. */
function shadeLump(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  dot: HTMLCanvasElement,
): void {
  const size = radius * LUMP_SHADE_SIZE;
  context.globalAlpha = SHADE_OPACITY;
  context.drawImage(dot, x + radius * 0.2 - size / 2, y + radius * 0.25 - size / 2, size, size);
  context.globalAlpha = 1;
}
