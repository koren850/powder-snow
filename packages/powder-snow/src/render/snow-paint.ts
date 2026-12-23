/** Paints one stretch of lying snow: the fill, broad soft shadows and fine grain. No outlines. */
import { noise } from '../math';
import type { SnowPoint } from './snow-shape';
import type { Theme } from './theme';

const LIP = 6; // px at most that the rounded end of a stretch bulges out
// The shadow along the lower edge: a few wide, faint strokes add up to a soft gradient.
const SHADOW_WIDTHS = [34, 29, 24, 20, 16, 12, 9, 6, 3]; // px; many close widths leave no visible bands
const SHADOW_OPACITY = 0.032; // of each stroke
const PATCH_SPACING = 44; // px between the broad shadow patches
const PATCH_SIZE = 110; // px across
const PATCH_OPACITY = 0.17;
const PATCH_FULL_DEPTH = 18; // px of depth from which patches show fully
const RIM_WIDTH = 3; // px; half of it falls inside the snow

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

/** The closed outline of one stretch, with rounded ends. */
function outline(run: readonly SnowPoint[]): Path2D {
  const path = new Path2D();
  const first = run[0]!;
  const last = run[run.length - 1]!;
  const bulge = (point: SnowPoint) => Math.min(LIP, (point.bottom - point.top) * 0.35);
  path.moveTo(first.x, first.top);
  curveThrough(path, run, 'top');
  path.bezierCurveTo(last.x + bulge(last), last.top, last.x + bulge(last), last.bottom, last.x, last.bottom);
  curveThrough(path, [...run].reverse(), 'bottom');
  path.bezierCurveTo(first.x - bulge(first), first.bottom, first.x - bulge(first), first.top, first.x, first.top);
  path.closePath();
  return path;
}

/** Patches sit at fixed places along the surface, so they do not swim while the snow grows. */
function drawPatches(
  context: CanvasRenderingContext2D,
  run: readonly SnowPoint[],
  dot: CanvasImageSource,
  seed: number,
  strength: number,
): void {
  const first = run[0]!;
  const last = run[run.length - 1]!;
  for (let slot = Math.floor(first.x / PATCH_SPACING); slot * PATCH_SPACING <= last.x; slot++) {
    const x = (slot + 0.5 * noise(seed + 1, slot)) * PATCH_SPACING;
    const index = run.findIndex((point) => point.x >= x);
    const point = run[index < 0 ? run.length - 1 : index]!;
    const depth = point.bottom - point.top;
    const size = PATCH_SIZE * (0.8 + 0.4 * noise(seed + 2, slot));
    const height = Math.min(size, depth * 1.2);
    const centre = point.top + depth * (0.75 + 0.2 * noise(seed + 3, slot));
    context.globalAlpha = Math.min(1, strength * PATCH_OPACITY * Math.min(1, depth / PATCH_FULL_DEPTH));
    context.drawImage(dot, x - size / 2, centre - height / 2, size, height);
  }
}

export interface SnowBrush {
  theme: Theme;
  dot: CanvasImageSource; // a soft spot of the shade colour
  grain: CanvasPattern;
  shading: number; // the setting
}

/** `area` is the box to lay the grain over, in the same coordinates as the runs. */
export function paintSnow(
  context: CanvasRenderingContext2D,
  runs: readonly SnowPoint[][],
  brush: SnowBrush,
  seed: number,
  area: { x: number; y: number; width: number; height: number },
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
  for (const run of runs) drawPatches(context, run, brush.dot, seed, shading);
  context.globalAlpha = Math.min(1, shading);
  context.fillStyle = brush.grain;
  context.fillRect(area.x, area.y, area.width, area.height);
  if (theme.rim > 0) {
    context.globalAlpha = theme.rim;
    context.lineWidth = RIM_WIDTH;
    for (const path of outlines) context.stroke(path);
  }
  context.restore();
}
