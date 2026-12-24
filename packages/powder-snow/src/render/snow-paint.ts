/** Paints one stretch of lying snow: the fill, broad slanting folds of shade and fine grain. No outlines. */
import { noise } from '../math';
import type { SnowPoint } from './snow-shape';
import type { Theme } from './theme';

const LIP = 8; // px at most that the rounded end of a stretch bulges out
const ROUNDNESS = 0.55; // bulge per px of thickness at which an end looks softly rounded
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

/** A smooth line through the points, from where the path already is. */
function curveThrough(path: Path2D, points: readonly SnowPoint[], side: 'top' | 'bottom'): void {
  for (let index = 1; index < points.length; index++) {
    const from = points[index - 1]!;
    const to = points[index]!;
    path.quadraticCurveTo(from.x, from[side], (from.x + to.x) / 2, (from[side] + to[side]) / 2);
  }
  const last = points[points.length - 1]!;
  path.lineTo(last.x, last[side]);
}

/**
 * The rounded end of a stretch, `reach` px out (negative: to the left). It leaves the top already turning down, so no
 * bead stands up at the tip.
 */
function cap(path: Path2D, end: SnowPoint, reach: number): void {
  const thickness = end.bottom - end.top;
  const from = reach > 0 ? end.top : end.bottom;
  const to = reach > 0 ? end.bottom : end.top;
  const shoulder = (y: number) => (y === end.top ? y + 0.3 * thickness : y);
  path.bezierCurveTo(end.x + reach, shoulder(from), end.x + reach, shoulder(to), end.x, to);
}

/** The closed outline of one stretch, with rounded ends. */
function outline(run: readonly SnowPoint[]): Path2D {
  const path = new Path2D();
  const first = run[0]!;
  const last = run[run.length - 1]!;
  const bulge = (point: SnowPoint) => Math.min(point.crisp ? FACE_BULGE : LIP, (point.bottom - point.top) * ROUNDNESS);
  path.moveTo(first.x, first.top);
  curveThrough(path, run, 'top');
  cap(path, last, bulge(last));
  curveThrough(path, [...run].reverse(), 'bottom');
  cap(path, first, -bulge(first));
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
  grain: CanvasPattern;
  shading: number; // the setting
  light: (context: CanvasRenderingContext2D, runs: readonly SnowPoint[][]) => void; // what the shape itself shades
}

/** The soft inner edge that keeps white snow visible on a white page. Only the half inside the snow is drawn. */
function strokeRim(context: CanvasRenderingContext2D, outlines: readonly Path2D[], theme: Theme): void {
  if (theme.rim <= 0) return;
  context.globalAlpha = theme.rim;
  context.strokeStyle = theme.shade;
  context.lineWidth = RIM_WIDTH;
  context.lineJoin = 'round';
  for (const path of outlines) context.stroke(path);
}

/**
 * Shows snow whose shape has changed since it was painted, without painting it again: the outline is filled as it is
 * now, and the earlier picture only colours it. The picture's soft folds and fine grain can lag a little unseen; the
 * edge, which the eye follows, cannot, nor can the light on fast-moving slopes, so a picture painted `unlit` gets it
 * here.
 */
export function paintMovedSnow(
  context: CanvasRenderingContext2D,
  runs: readonly SnowPoint[][],
  brush: SnowBrush,
  picture: { canvas: CanvasImageSource; x: number; y: number; width: number; height: number; unlit: boolean },
): void {
  const { theme } = brush;
  const outlines = runs.map(outline);
  const whole = new Path2D();
  for (const path of outlines) whole.addPath(path);
  context.save();
  context.fillStyle = theme.snow;
  context.fill(whole);
  // The clip keeps the picture off any other snow behind; source-atop keeps the edge as soft as the fill made it.
  context.clip(whole);
  context.globalCompositeOperation = 'source-atop';
  context.drawImage(picture.canvas, picture.x, picture.y, picture.width, picture.height);
  if (picture.unlit) {
    // The clip is enough to keep the light on the snow, and without a graphics chip this mode is much cheaper.
    context.globalCompositeOperation = 'source-over';
    brush.light(context, runs);
  }
  strokeRim(context, outlines, theme);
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
 * `area` is the box to lay the grain over, in the same coordinates as the runs. `rimless` and `unlit` leave out what
 * paintMovedSnow then draws itself.
 */
export function paintSnow(
  context: CanvasRenderingContext2D,
  runs: readonly SnowPoint[][],
  brush: SnowBrush,
  seed: number,
  area: { x: number; y: number; width: number; height: number },
  { rimless, unlit }: { rimless: boolean; unlit: boolean },
): void {
  const { theme, shading } = brush;
  const outlines = runs.map(outline);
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
    curveThrough(lowerEdge, run, 'bottom');
    for (const width of SHADOW_WIDTHS) {
      context.lineWidth = width;
      context.stroke(lowerEdge);
    }
  }
  for (const run of runs) drawDents(context, run, shading);
  for (const run of runs) drawFolds(context, run, brush, seed);
  if (!unlit) brush.light(context, runs);
  context.globalAlpha = Math.min(1, shading);
  context.fillStyle = brush.grain;
  context.fillRect(area.x, area.y, area.width, area.height);
  if (!rimless) strokeRim(context, outlines, theme);
  context.restore();
}
