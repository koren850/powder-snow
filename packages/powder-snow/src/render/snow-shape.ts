/** Turns the columns of a snow field into outlines to fill. Positions are relative to the surface. */
import { heightOf } from '../geometry';
import { noise, smoothstep } from '../math';
import { CELL, type SnowField, type SurfaceKind } from '../model';

const THINNEST = 0.05; // px; less snow than this is not drawn, being too thin to see
const SEAT = 2.5; // px that deep snow sags over the face of its surface,
const WAVE = 2.5; // px that this lower edge waves up and down,
const WAVE_LENGTH = 55; // px from a low place to the next high one,
const FULL_WAVE_DEPTH = 20; // and px of depth from which it does so fully: thin snow follows the edge closely
const OVER_A_CORNER = 3; // px below the top edge from which a column hangs over a rounded corner,
const THIN_LIP = 5; // px, and there less snow than this, or than
const DRIP_SHARE = 0.59; // this share of the drop, would trail down the corner as a drip
const SHOULDER = 8; // points (24 px) over which a loaf of frozen snow rounds over to its end
const LOAF_TIP = 0.75; // height of its very end as a share of the depth where the rounding begins
const THIN_END = 5; // px of depth at an end up to which snow follows the rounded corner down,
const FULL_END = 18; // and from which it covers the corner like a cap instead
const LEAST_HOLD = 1.2; // px of depth beside a corner for each px of the corner, up to which snow only follows it,
const FULL_HOLD = 2.1; // and from which the snow is thick enough to reach out over all of it
const STEEPEST_HOLD = 1.4; // px down per px along, about 55 degrees: snow slides off what is steeper
const CAP_HANGS = 3; // px below the top edge that such a cap reaches over the corner,
const CAP_CURLS = 2.5; // and px by which its lower edge curls up again at the very end
const MOST_CURLED = 0.2; // of the thickness that the end has
const END_REACH = 10; // columns from a field's end within which a stretch ends at the element's end
const LIP_COLUMNS = 2; // that hang past each end of an element (snow/field.ts)
const LEAST_TIP = 0.5; // of its thickness a column before that the very end keeps
const PAST_THE_PAGE = 2; // columns that the ground is drawn past the sides of the page, so that no rounded end shows
const INSIDE = 4; // columns from a field's end beyond which a stretch ends where the snow was cut or broke off

/** One column: where the snow starts and ends. The last point of a stretch can lie between two columns. */
export interface SnowPoint {
  column: number;
  x: number;
  top: number;
  bottom: number;
  dent: number; // px by which packing has lowered the top
  depth?: number; // of the snow as drawn, without the drop of a rounded corner under it
  blunt?: number; // 0..1: how sheer a stretch that ends here ends, as deep snow and broken frozen snow do
}

/** The column's snow, its depth averaged with its neighbours so that no steps or small nubs show. */
function pointAt(field: SnowField, index: number, seed: number, kind: SurfaceKind): SnowPoint {
  const depth = heightOf(field, index);
  const neighbour = (column: number) => {
    const other = column >= 0 && column < field.columns ? heightOf(field, column) : 0;
    return other > THINNEST ? other : depth;
  };
  // Depth is averaged, not height: around a rounded corner the base drops fast, and averaging heights knots the lip.
  const near = neighbour(index - 1) + neighbour(index + 1);
  const far = neighbour(index - 2) + neighbour(index + 2);
  const smoothed = (far + 4 * near + 6 * depth) / 16;
  const x = field.start + (index + 0.5) * CELL;
  const fade = Math.min(1, depth / FULL_WAVE_DEPTH);
  // The ground is the bottom of the page, where a waving edge would only show gaps.
  const wave = kind === 'ground' ? 0 : WAVE * noise(seed, x / WAVE_LENGTH);
  const sag = (SEAT + wave) * fade;
  const base = field.base[index]!;
  const curve = base <= OVER_A_CORNER ? base : lowestHold(field, index);
  // A full loaf of frozen snow ends level with the corner; hanging as low as the corner does, its lip would be a knob.
  const inner = Math.min(Math.max(index, LIP_COLUMNS), field.columns - 1 - LIP_COLUMNS);
  const cap = kind === 'ground' ? 0 : smoothstep(THIN_END, FULL_END, depth) * holdOver(field, index);
  const under =
    field.hold > 0 && kind !== 'ground'
      ? Math.min(base, field.base[inner]!)
      : curve - cap * Math.max(0, curve - CAP_HANGS);
  // Only snow pressed by a ball is dented; a pushed heap is dense, but nothing has stood on it.
  const dent = field.yields > 0 ? Math.min(field.packed[index]!, field.firm[index]!) * field.give : 0;
  const blunt = field.hold > 0 ? Number(index >= INSIDE && index < field.columns - INSIDE) : cap;
  return { column: index, x, top: base - smoothed, bottom: under + sag, dent, depth: smoothed + sag, blunt };
}

/**
 * How well the snow beside a rounded corner holds up what is over it, 0..1. Snow reaches out over nothing only as far
 * as it is thick: what is left on a corner by itself, or in the thin edge of a heap, lies on the curve.
 */
function holdOver(field: SnowField, index: number): number {
  const inwards = index < field.columns / 2 ? 1 : -1;
  let flat = index;
  while (field.base[flat]! > OVER_A_CORNER && field.base[flat + inwards]! < field.base[flat]!) flat += inwards;
  if (flat === index) return 1;
  const corner = (inwards > 0 ? flat : field.columns - 1 - flat) * CELL;
  return smoothstep(LEAST_HOLD, FULL_HOLD, heightOf(field, flat) / corner);
}

/** How far down a corner snow can lie at this column: past where it grows too steep, it only hangs over a little. */
function lowestHold(field: SnowField, index: number): number {
  const inwards = index < field.columns / 2 ? 1 : -1;
  let column = index;
  // The columns that hang past the end have the same drop as the last one over the element.
  const isOver = (at: number) => at >= LIP_COLUMNS && at < field.columns - LIP_COLUMNS;
  const drop = (at: number) => field.base[at]! - field.base[at + inwards]!;
  while (column !== Math.floor(field.columns / 2) && (!isOver(column) || drop(column) > STEEPEST_HOLD * CELL)) {
    column += inwards;
  }
  return field.base[column]!;
}

/** One list of points for every unbroken stretch of snow, left to right. */
export function snowRuns(field: SnowField, seed: number, kind: SurfaceKind): SnowPoint[][] {
  const runs: SnowPoint[][] = [];
  let first = -1;
  for (let index = 0; index <= field.columns; index++) {
    const covered = index < field.columns && spare(field, index, kind) > 0;
    if (covered && first < 0) first = index;
    if (covered || first < 0) continue;
    const run = runBetween(field, first, index - 1, seed, kind);
    // Of snow on the outermost column alone nothing is shown.
    if (run.length > 0) runs.push(run);
    first = -1;
  }
  return runs;
}

function runBetween(field: SnowField, first: number, last: number, seed: number, kind: SurfaceKind): SnowPoint[] {
  const run: SnowPoint[] = [];
  for (let column = first; column <= last; column++) run.push(pointAt(field, column, seed, kind));
  if (kind === 'ground') {
    if (first === 0) run.unshift(...pastThePage(run[0]!, -1).reverse());
    if (last === field.columns - 1) run.push(...pastThePage(run[run.length - 1]!, 1));
    return run;
  }
  if (field.hold > 0) {
    if (first < END_REACH) roundOver(run, 0, 1);
    if (last >= field.columns - END_REACH) roundOver(run, run.length - 1, -1);
    return run;
  }
  // The very end lies where the snow runs out, not at the last column that has any, or it would move in jumps.
  if (first > 0) run.unshift(endBetween(field, first, first - 1, seed, kind));
  if (last < field.columns - 1) run.push(endBetween(field, last, last + 1, seed, kind));
  // The rounded end takes the place of the outermost column, which has the same drop under it as the one before: drawn
  // as well, it would bend the lip outwards into a knob.
  const shown = run.filter(({ column }) => column >= 1 && column <= field.columns - 2);
  if (first < LIP_COLUMNS) goOnDown(shown, 0, 1);
  if (last >= field.columns - LIP_COLUMNS) goOnDown(shown, shown.length - 1, -1);
  for (const end of new Set([shown[0], shown[shown.length - 1]])) {
    // No further than leaves a round end: a thin one would point outwards as a whisker.
    if (end) end.bottom -= Math.min(CAP_CURLS * (end.blunt ?? 0), MOST_CURLED * Math.max(0, end.bottom - end.top));
  }
  return shown;
}

/**
 * Lets the top line go on past the end of an element as steeply as it came. There the corner has ended and the side
 * drops no further, so the snow as it lies would turn outwards again.
 */
function goOnDown(run: SnowPoint[], end: number, inwards: -1 | 1): void {
  const [tip, before, earlier] = [run[end], run[end + inwards], run[end + 2 * inwards]];
  if (!tip || !before || !earlier) return;
  const slope = (before.top - earlier.top) / (before.x - earlier.x);
  const lowest = tip.bottom - LEAST_TIP * (before.bottom - before.top);
  tip.top = Math.max(tip.top, Math.min(lowest, before.top + slope * (tip.x - before.x)));
}

/** The ground goes on level past the sides of the page. */
function pastThePage(end: SnowPoint, side: -1 | 1): SnowPoint[] {
  return Array.from({ length: PAST_THE_PAGE }, (_, i) => {
    const beyond = side * (i + 1);
    return { ...end, column: end.column + beyond, x: end.x + beyond * CELL };
  });
}

/** The point between the last column that is drawn and the next, which is not, where the snow becomes too thin. */
function endBetween(field: SnowField, drawn: number, bare: number, seed: number, kind: SurfaceKind): SnowPoint {
  const from = pointAt(field, drawn, seed, kind);
  const to = pointAt(field, bare, seed, kind);
  const left = spare(field, drawn, kind);
  const share = left / (left - spare(field, bare, kind));
  const between = (a: number, b: number) => a + (b - a) * share;
  return {
    ...from,
    column: between(from.column, to.column),
    x: between(from.x, to.x),
    top: between(from.top, to.top),
    bottom: between(from.bottom, to.bottom),
  };
}

/**
 * The end of a loaf of frozen snow is round all the way over. Drawn column by column it would follow the corner down
 * and then stick out level past it, like the rim of a bell.
 */
function roundOver(run: SnowPoint[], end: number, inwards: -1 | 1): void {
  const reach = Math.min(SHOULDER, Math.floor((run.length - 1) / 2));
  for (let i = 0; i < reach; i++) {
    const point = run[end + inwards * i]!;
    const round = Math.sqrt(1 - (1 - (i + 1) / (reach + 1)) ** 2);
    // By its own depth, so that the rounding runs into the pile without a ledge.
    point.top = point.bottom - point.depth! * (LOAF_TIP + (1 - LOAF_TIP) * round);
  }
}

/**
 * Px by which this column's snow is thick enough to be drawn; not if negative. Thin snow trailing down a corner is left
 * out, so that the stretch ends in a full round lip.
 */
function spare(field: SnowField, column: number, kind: SurfaceKind): number {
  const drop = field.base[column]!;
  const onCorner = kind !== 'ground' && drop > OVER_A_CORNER;
  return heightOf(field, column) - (onCorner ? Math.max(THIN_LIP, DRIP_SHARE * drop) : THINNEST);
}

/** The smallest box around the runs, or null when there is no snow. */
export function boundsOf(
  runs: readonly SnowPoint[][],
): { left: number; top: number; right: number; bottom: number } | null {
  if (runs.length === 0) return null;
  const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const run of runs) {
    for (const point of run) {
      bounds.left = Math.min(bounds.left, point.x);
      bounds.right = Math.max(bounds.right, point.x);
      bounds.top = Math.min(bounds.top, point.top);
      bounds.bottom = Math.max(bounds.bottom, point.bottom);
    }
  }
  return bounds;
}
