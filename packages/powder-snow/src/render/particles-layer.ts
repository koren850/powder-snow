/** Draws flakes and crumbs. */
import { PACKING, radiusForArea, radiusOfPiece } from '../geometry';
import { chanceOf, clamp } from '../math';
import { GRAIN, STEP, type Flakes, type Grains, type Settings } from '../model';
import { createCanvas, createGrainPattern, createSoftDot } from './textures';
import type { Theme } from './theme';

// Flakes are drawn in three groups; larger ones look nearer, so they are more solid.
const GROUPS = [
  { from: 1, opacity: 0.55 },
  { from: 1.5, opacity: 0.72 },
  { from: 2, opacity: 0.86 },
] as const;
const ROUND_FROM = 1.6; // px across; a smaller square cannot be told from a dot
// A flake is a stroke too short to see with caps on its ends, and all of like width are one path: that takes the browser
// a quarter of the time of filling a circle for each.
const DOT_LENGTH = 0.01; // px; a stroke of no length at all draws nothing
// A fast flake is seen as the short way it goes in this time, as the eye and a camera do. At the default fall
// speed none is as fast as BLURS_FROM in calm air, and all stay dots.
const EXPOSURE = 0.01; // s
const BLURS_FROM = 100; // px/s
const WIDTH_STEP = 0.1; // px, before the flakeSize setting, between the widths they are drawn in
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

/** Where a flake is between steps: a little behind its position, along its speed. */
export function drawnAt(position: number, speed: number, alpha: number): number {
  return position - speed * STEP * (1 - alpha);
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

function drawnText(text: string, color: string): HTMLCanvasElement {
  const canvas = createCanvas(EMOJI_PICTURE, EMOJI_PICTURE);
  const context = canvas.getContext('2d')!;
  context.font = `${EMOJI_PICTURE * 0.8}px sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  // Letters and plain symbols take this colour, or they would be black and unseen on a dark page.
  context.fillStyle = color;
  context.fillText(text, EMOJI_PICTURE / 2, EMOJI_PICTURE / 2, EMOJI_PICTURE);
  return canvas;
}

/** The flakes of one group as paths, indexed by their width in steps of WIDTH_STEP. */
interface Dots {
  still: Path2D[];
  blurred: Path2D[]; // the fast ones, as streaks
}

function dotsByGroup(flakes: Flakes, alpha: number): Dots[] {
  const groups: Dots[] = GROUPS.map(() => ({ still: [], blurred: [] }));
  const { x, y, vx, vy, size, fullSize, hidden } = flakes;
  for (let index = 0; index < flakes.count; index++) {
    if (hidden[index]) continue;
    const full = fullSize[index]!;
    const group = groups[full < GROUPS[1].from ? 0 : full < GROUPS[2].from ? 1 : 2]!;
    const step = Math.max(1, Math.round(size[index]! / WIDTH_STEP));
    const speed = Math.hypot(vx[index]!, vy[index]!);
    const path = (group[speed > BLURS_FROM ? 'blurred' : 'still'][step] ??= new Path2D());
    const left = drawnAt(x[index]!, vx[index]!, alpha);
    const middle = drawnAt(y[index]!, vy[index]!, alpha);
    path.moveTo(left, middle);
    if (speed <= BLURS_FROM) path.lineTo(left + DOT_LENGTH, middle);
    else {
      const seconds = (EXPOSURE * (speed - BLURS_FROM)) / speed;
      path.lineTo(left - vx[index]! * seconds, middle - vy[index]! * seconds);
    }
  }
  return groups;
}

function drawDots(
  context: CanvasRenderingContext2D,
  flakes: Flakes,
  theme: Theme,
  settings: Settings,
  alpha: number,
): void {
  dotsByGroup(flakes, alpha).forEach((dots, group) => {
    const { from, opacity } = GROUPS[group]!;
    const solid = Math.min(1, opacity * settings.flakeOpacity * (theme.flakeEdge ? RINGED_BOOST : 1));
    /** Strokes them all, those of full size `grow` px wider than they are and those still growing in proportion. */
    const strokeDots = (color: string, grow: number) => {
      context.strokeStyle = color;
      for (const paths of [dots.still, dots.blurred]) {
        paths.forEach((path, step) => {
          const size = step * WIDTH_STEP;
          context.lineWidth = size * settings.flakeSize + grow * Math.min(1, size / from);
          // The ends of a streak are not looked at, and round ones take a fifth longer to draw.
          const isRound = paths === dots.still && context.lineWidth >= ROUND_FROM;
          context.lineCap = isRound ? 'round' : 'square';
          context.stroke(path);
        });
      }
    };
    if (theme.flakeEdge) {
      context.globalAlpha = solid * EDGE_OPACITY;
      strokeDots(theme.flakeEdge, 2 * EDGE_WIDTH);
    }
    context.globalAlpha = solid;
    strokeDots(theme.flake, 0);
  });
}

function drawEmoji(
  context: CanvasRenderingContext2D,
  flakes: Flakes,
  picture: HTMLCanvasElement,
  settings: Settings,
  alpha: number,
): void {
  context.globalAlpha = Math.min(1, settings.flakeOpacity);
  for (let index = 0; index < flakes.count; index++) {
    if (flakes.hidden[index]) continue;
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

function drawGrains(context: CanvasRenderingContext2D, grains: Grains, theme: Theme, alpha: number): void {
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
function drawLumps(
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

/** A picture that is slow to make and stamped many times: made again only when what it shows changes. */
function keptPicture<Picture>(make: (...of: string[]) => Picture) {
  let kept: { of: string; picture: Picture } | null = null;
  return (...of: string[]): Picture => {
    const key = of.join('\n');
    if (kept?.of !== key) kept = { of: key, picture: make(...of) };
    return kept.picture;
  };
}

export interface ParticlePainter {
  /** The part of the lumps that is in the snow; call it before the snow is drawn. */
  drawLumps(context: CanvasRenderingContext2D, grains: Grains, theme: Theme, alpha: number): void;
  draw(
    context: CanvasRenderingContext2D,
    flakes: Flakes,
    grains: Grains,
    theme: Theme,
    settings: Settings,
    alpha: number,
  ): void;
}

export function createParticlePainter(): ParticlePainter {
  const textPicture = keptPicture((text, color) => drawnText(text!, color!));
  const shadePicture = keptPicture((color) => createSoftDot(color!));
  const grainPicture = keptPicture((shade) => createGrainPattern(createCanvas(1, 1).getContext('2d')!, shade!));
  return {
    drawLumps(context, grains, theme, alpha) {
      const dot = () => shadePicture(theme.shade);
      drawLumps(context, grains, theme, dot, () => grainPicture(theme.shade), alpha);
    },
    draw(context, flakes, grains, theme, settings, alpha) {
      context.save();
      if (grains.count > 0) drawGrains(context, grains, theme, alpha);
      // A plain symbol has no ring, so on a light page it takes the ring's colour.
      if (settings.emoji) {
        drawEmoji(context, flakes, textPicture(settings.emoji, theme.flakeEdge || theme.flake), settings, alpha);
      } else {
        drawDots(context, flakes, theme, settings, alpha);
      }
      context.restore();
    },
  };
}
