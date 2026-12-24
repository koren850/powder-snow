/** Paints one stretch of lying snow: the fill, broad slanting folds of shade and fine grain. No outlines. */
import { noise } from '../math';
import type { SnowPoint } from './snow-shape';
import { GRAIN_TILE } from './textures';
import type { Theme } from './theme';

const LONGEST_NOSE = 12; // px at most that the rounded end of a stretch goes on along its top line
const NOSE = 0.5; // of its thickness that it does: a little less than half round
const UNDER_NOSE = 0.2; // of its thickness that it goes on along the lower edge, which it hugs
const NOSE_SPAN = 3; // columns over which the direction of those lines is taken
// The faint shadow along the lower edge: a few wide strokes add up to a soft gradient.
const SHADOW_WIDTHS = [26, 20, 15, 11, 7, 4]; // px; many close widths leave no visible bands
const SHADOW_OPACITY = 0.018; // of each stroke
// Broad folds of shade lie slantwise across the snow, each with a lighter ridge beside it.
const FOLD_SPACING = 76; // px between them
const FOLD_LENGTH = 130; // px
const FOLD_BREADTH = 46; // px
const FOLD_SLANT = 0.5; // rad from level, falling to the right
const FOLD_OPACITY = 0.15;
const RIDGE_OPACITY = 0.2;
const FOLD_FULL_DEPTH = 18; // px of depth from which folds show fully
const FOLD_ON_SLOPE = 0.7; // share of a fold that goes where the snow is steep and its own shape shades it
const FOLD_SLOPE_SPAN = 5; // columns to each side over which that steepness is taken
const RIM_WIDTH = 3; // px; half of it falls inside the snow
const FACE_BULGE = 1.5; // px that a broken face of frozen snow stands out: nearly flat, or a cut would look like dough
// Pressed snow is smoother and denser than what fell, and lies in a hollow: a shade along its surface.
const DENT_WIDTHS = [9, 6, 3]; // px; added up, a soft edge inside the snow
const DENT_OPACITY = 0.07; // of each stroke, on snow packed DENT_FULL deep
const DENT_FULL = 6; // px
const DENT_SEEN = 0.5; // px of packing from which it is shaded
const DENT_SHADES = 4; // steps of opacity up to full; more would not be told apart
const GRAIN_STRIP = GRAIN_TILE / 2; // px; the grain is laid in strips this wide, each only as high as its snow
const GRAIN_MARGIN = LONGEST_NOSE + 2; // px round the points of an outline within which its snow ends

/** A smooth line along an edge of a stretch, from its first point, where the path already is; or back from its last. */
function curveAlong(path: Path2D, run: readonly SnowPoint[], side: 'top' | 'bottom', back = false): void {
  const [first, last, step] = back ? [run.length - 1, 0, -1] : [0, run.length - 1, 1];
  for (let index = first; index !== last; index += step) {
    const from = run[index]!;
    const to = run[index + step]!;
    path.quadraticCurveTo(from.x, from[side], (from.x + to.x) / 2, (from[side] + to[side]) / 2);
  }
  path.lineTo(run[last]!.x, run[last]![side]);
}

/** Which way an edge of a stretch is heading as it reaches the end, as a step of length 1. */
function heading(run: readonly SnowPoint[], end: number, inwards: -1 | 1, side: 'top' | 'bottom'): [number, number] {
  const last = run[end]!;
  const before = run[end + inwards * Math.min(NOSE_SPAN, run.length - 1)]!;
  const length = Math.hypot(last.x - before.x, last[side] - before[side]);
  return length > 0 ? [(last.x - before.x) / length, (last[side] - before[side]) / length] : [-inwards, 0];
}

/** Where the curve of a rounded end leaves its two edges: on along the top line, so that no bead stands at the tip. */
function noseOf(run: readonly SnowPoint[], end: number, inwards: -1 | 1): { top: Handle; bottom: Handle } {
  const point = run[end]!;
  const thickness = point.bottom - point.top;
  const [topX, topY] = heading(run, end, inwards, 'top');
  const [bottomX, bottomY] = heading(run, end, inwards, 'bottom');
  const along = Math.min(point.crisp ? FACE_BULGE : LONGEST_NOSE, NOSE * thickness);
  const under = Math.min(along, UNDER_NOSE * thickness);
  return {
    // A top line that rises to the end, as at the wall of a furrow, is not followed up into the air.
    top: { x: point.x + topX * along, y: point.top + Math.max(0, topY) * along },
    bottom: { x: point.x + bottomX * under, y: point.bottom + bottomY * under },
  };
}

interface Handle {
  x: number;
  y: number;
}

/** The closed outline of one stretch, with rounded ends. */
function outline(run: readonly SnowPoint[]): Path2D {
  const path = new Path2D();
  const first = run[0]!;
  const last = run[run.length - 1]!;
  path.moveTo(first.x, first.top);
  curveAlong(path, run, 'top');
  const right = noseOf(run, run.length - 1, -1);
  path.bezierCurveTo(right.top.x, right.top.y, right.bottom.x, right.bottom.y, last.x, last.bottom);
  curveAlong(path, run, 'bottom', true);
  const left = noseOf(run, 0, 1);
  path.bezierCurveTo(left.bottom.x, left.bottom.y, left.top.x, left.top.y, first.x, first.top);
  path.closePath();
  return path;
}

/** Folds sit at fixed places along the surface, so they do not swim while the snow grows. */
function drawFolds(context: CanvasRenderingContext2D, run: readonly SnowPoint[], brush: SnowBrush, seed: number): void {
  const first = run[0]!;
  const last = run[run.length - 1]!;
  let index = 0;
  for (let slot = Math.floor(first.x / FOLD_SPACING) - 1; (slot - 1) * FOLD_SPACING <= last.x; slot++) {
    const x = (slot + 0.8 * noise(seed + 1, slot)) * FOLD_SPACING;
    while (index < run.length - 1 && run[index]!.x < x) index++;
    const point = run[index]!;
    const depth = point.bottom - point.top;
    const size = 1 + 0.35 * noise(seed + 2, slot);
    const length = FOLD_LENGTH * size;
    const breadth = Math.min(FOLD_BREADTH * size, depth);
    const y = point.top + depth * (0.65 + 0.2 * noise(seed + 3, slot));
    const before = run[Math.max(0, index - FOLD_SLOPE_SPAN)]!;
    const after = run[Math.min(run.length - 1, index + FOLD_SLOPE_SPAN)]!;
    const steepness = Math.min(1, Math.abs(after.top - before.top) / Math.max(1, after.x - before.x));
    const strength = brush.shading * Math.min(1, depth / FOLD_FULL_DEPTH) * (1 - FOLD_ON_SLOPE * steepness);
    context.save();
    context.translate(x, y);
    context.rotate(FOLD_SLANT * (1 + 0.4 * noise(seed + 4, slot)) * Math.min(1, depth / FOLD_BREADTH + 0.3));
    context.globalAlpha = Math.min(1, strength * FOLD_OPACITY);
    context.drawImage(brush.dot, -length / 2, -breadth / 2, length, breadth);
    context.globalAlpha = Math.min(1, strength * RIDGE_OPACITY);
    context.drawImage(brush.white, -length / 2, -breadth * 1.2, length, breadth);
    context.restore();
  }
}

export interface SnowBrush {
  theme: Theme;
  dot: CanvasImageSource; // a soft spot of the shade colour
  white: CanvasImageSource; // and a white one
  grain: HTMLCanvasElement; // a tile of it
  shading: number; // the setting
  light: (context: CanvasRenderingContext2D, runs: readonly SnowPoint[][]) => void; // what the shape itself shades
}

/** The stretches of snow on one surface, and their outlines ready to draw. */
export interface SnowShape {
  runs: readonly SnowPoint[][];
  outlines: readonly Path2D[];
}

export function shapeOf(runs: readonly SnowPoint[][]): SnowShape {
  return { runs, outlines: runs.map(outline) };
}

/**
 * The soft inner edge that keeps white snow visible on a white page. Only the half inside the snow is drawn. It is
 * never part of a picture: drawn over one that had it already, it blinked darker each time the snow grew.
 */
export function strokeRim(context: CanvasRenderingContext2D, { outlines }: SnowShape, theme: Theme): void {
  if (theme.rim <= 0) return;
  context.save();
  context.globalCompositeOperation = 'source-atop';
  context.globalAlpha = theme.rim;
  context.strokeStyle = theme.shade;
  context.lineWidth = RIM_WIDTH;
  context.lineJoin = 'round';
  for (const path of outlines) context.stroke(path);
  context.restore();
}

/**
 * Shows snow whose shape has changed since it was painted, without painting it again: the outline is filled as it is
 * now, and the earlier picture only colours it. The picture's soft folds and fine grain can lag a little unseen; the
 * edge, which the eye follows, cannot, nor can the light on fast-moving slopes, so a picture painted `unlit` gets it
 * here. `moved` is how far the snow is from the outline it was painted with: `none`, too little to see or `far`.
 */
export function paintMovedSnow(
  context: CanvasRenderingContext2D,
  { runs, outlines }: SnowShape,
  brush: SnowBrush,
  picture: { canvas: CanvasImageSource; x: number; y: number; width: number; height: number; unlit: boolean },
  moved: 'none' | 'little' | 'far',
): void {
  const whole = outlines.length === 1 ? outlines[0]! : new Path2D();
  if (outlines.length > 1) for (const path of outlines) whole.addPath(path);
  context.save();
  if (moved !== 'none') {
    context.fillStyle = brush.theme.snow;
    context.fill(whole);
  }
  // The clip keeps the picture off any other snow behind; source-atop keeps the edge as soft as the fill made it.
  if (moved === 'far' || picture.unlit) context.clip(whole);
  context.globalCompositeOperation = moved === 'none' ? 'source-over' : 'source-atop';
  context.drawImage(picture.canvas, picture.x, picture.y, picture.width, picture.height);
  if (picture.unlit) {
    // The clip is enough to keep the light on the snow, and without a graphics chip this mode is much cheaper.
    context.globalCompositeOperation = 'source-over';
    brush.light(context, runs);
  }
  context.restore();
}

/**
 * Shades the surface of snow that has been packed down. Where nothing compacts, no point has a dent. Segments of like
 * depth are stroked as one path: each on its own would cost a stroke a column, and show a bead where two overlap.
 */
function drawDents(context: CanvasRenderingContext2D, run: readonly SnowPoint[], shading: number): void {
  const paths: Path2D[] = []; // indexed by shade
  let last = 0;
  for (let index = 1; index < run.length; index++) {
    const from = run[index - 1]!;
    const to = run[index]!;
    const dent = (from.dent + to.dent) / 2;
    const shade = dent < DENT_SEEN ? 0 : Math.ceil(Math.min(1, dent / DENT_FULL) * DENT_SHADES);
    if (shade > 0) {
      const path = (paths[shade] ??= new Path2D());
      if (shade !== last) path.moveTo(from.x, from.top);
      path.lineTo(to.x, to.top);
    }
    last = shade;
  }
  paths.forEach((path, shade) => {
    context.globalAlpha = Math.min(1, (DENT_OPACITY * shading * shade) / DENT_SHADES);
    for (const width of DENT_WIDTHS) {
      context.lineWidth = width;
      context.stroke(path);
    }
  });
}

/**
 * Lays grain over the snow. Only over the rows that hold some: most of the box round a hill or a box with thin snow is
 * air, and without a graphics chip colouring nothing takes as long as colouring snow.
 */
function stampGrain(context: CanvasRenderingContext2D, runs: readonly SnowPoint[][], grain: HTMLCanvasElement): void {
  const strips = new Map<number, { top: number; bottom: number }>();
  for (const { x, top, bottom } of runs.flat()) {
    for (const edge of [x - GRAIN_MARGIN, x + GRAIN_MARGIN]) {
      const strip = Math.floor(edge / GRAIN_STRIP);
      const rows = strips.get(strip) ?? { top: Infinity, bottom: -Infinity };
      rows.top = Math.min(rows.top, Math.floor(top) - GRAIN_MARGIN);
      rows.bottom = Math.max(rows.bottom, Math.ceil(bottom) + GRAIN_MARGIN);
      strips.set(strip, rows);
    }
  }
  const scale = grain.width / GRAIN_TILE;
  for (const [strip, { top, bottom }] of strips) {
    const x = strip * GRAIN_STRIP;
    const across = x - Math.floor(x / GRAIN_TILE) * GRAIN_TILE;
    for (let y = top; y < bottom;) {
      const down = y - Math.floor(y / GRAIN_TILE) * GRAIN_TILE;
      const height = Math.min(GRAIN_TILE - down, bottom - y);
      const from = [across * scale, down * scale, GRAIN_STRIP * scale, height * scale] as const;
      context.drawImage(grain, ...from, x, y, GRAIN_STRIP, height);
      y += height;
    }
  }
}

/** Paints a picture of the snow. `unlit` leaves out the light, which paintMovedSnow then draws itself. */
export function paintSnow(
  context: CanvasRenderingContext2D,
  { runs, outlines }: SnowShape,
  brush: SnowBrush,
  seed: number,
  unlit: boolean,
): void {
  const { theme, shading } = brush;
  context.fillStyle = theme.snow;
  for (const path of outlines) context.fill(path);

  // Everything from here on only colours snow that is already there.
  context.save();
  context.globalCompositeOperation = 'source-atop';
  context.strokeStyle = theme.shade;
  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.globalAlpha = Math.min(1, SHADOW_OPACITY * shading);
  for (const run of runs) {
    const lowerEdge = new Path2D();
    lowerEdge.moveTo(run[0]!.x, run[0]!.bottom);
    curveAlong(lowerEdge, run, 'bottom');
    for (const width of SHADOW_WIDTHS) {
      context.lineWidth = width;
      context.stroke(lowerEdge);
    }
  }
  for (const run of runs) drawDents(context, run, shading);
  for (const run of runs) drawFolds(context, run, brush, seed);
  if (!unlit) brush.light(context, runs);
  context.globalAlpha = Math.min(1, shading);
  stampGrain(context, runs, brush.grain);
  context.restore();
}
