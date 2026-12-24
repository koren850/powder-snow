/** Turns the columns of a snow field into outlines to fill. Positions are relative to the surface. */
import { heightOf } from '../geometry';
import { noise } from '../math';
import { CELL, type SnowField, type SurfaceKind } from '../model';

const THINNEST = 0.3; // px; less snow than this is not drawn
const SEAT = 1; // px the snow overlaps its surface, so that no gap shows between them
const WAVE = 0.8; // px the lower edge waves up and down
const WAVE_LENGTH = 22; // px between the waves of the lower edge
const OVER_A_CORNER = 3; // px below the top edge from which a column hangs over a rounded corner,
const THIN_LIP = 5; // px, and there less snow than this, or than
const DRIP_SHARE = 0.59; // this share of the drop, would trail down the corner as a drip
const CUSHION = 14; // points (42 px) over which the pile at an element's end is rounded off
const SHOULDER = 8; // points (24 px) over which a loaf of frozen snow rounds over to its end
const LOAF_TIP = 0.75; // height of its very end as a share of the depth where the rounding begins
const TIP_FULLNESS = 0.65; // height of that rounding at the tip as a share of the depth where it begins
const END_REACH = 10; // columns from a field's end within which a stretch ends at the element's end
const FULL_WAVE_DEPTH = 6; // px of depth from which the lower edge waves fully
const LIP_COLUMNS = 2; // that hang past each end of an element (snow/field.ts)
const INSIDE = 4; // columns from a field's end beyond which a stretch ends where the snow was cut or broke off

/** One column: where the snow starts and ends. */
export interface SnowPoint {
  x: number;
  top: number;
  bottom: number;
  dent: number; // px by which packing has lowered the top
  depth?: number; // of the snow as drawn, without the drop of a rounded corner under it
  crisp?: boolean; // if a stretch ends here, it ends in a broken face of frozen snow, not a soft edge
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
  // The outermost columns of the lip hang over a corner, where full depth would end in a knob.
  const taper = kind === 'ground' ? 1 : Math.min(1, (Math.min(index, field.columns - 1 - index) + 1) / 3);
  const smoothed = (taper * (far + 4 * near + 6 * depth)) / 16;
  const x = field.start + (index + 0.5) * CELL;
  const fade = Math.min(1, depth / FULL_WAVE_DEPTH);
  // The ground is the bottom of the page, where a waving edge would only show gaps.
  const wave = kind === 'ground' ? 0 : WAVE * noise(seed, x / WAVE_LENGTH);
  const base = field.base[index]!;
  // A full loaf of frozen snow ends level with the corner; hanging as low as the corner does, its lip would be a knob.
  const inner = Math.min(Math.max(index, LIP_COLUMNS), field.columns - 1 - LIP_COLUMNS);
  const under = field.hold > 0 && kind !== 'ground' ? Math.min(base, field.base[inner]!) : base;
  // Only snow pressed by a ball is dented; a pushed heap is dense, but nothing has stood on it.
  const dent = field.yields > 0 ? Math.min(field.packed[index]!, field.firm[index]!) * field.give : 0;
  const crisp = field.hold > 0 && index >= INSIDE && index < field.columns - INSIDE;
  return { x, top: base - smoothed, bottom: under + (SEAT + wave) * fade, dent, depth: smoothed, crisp };
}

/** One list of points for every unbroken stretch of snow, left to right. */
export function snowRuns(field: SnowField, seed: number, kind: SurfaceKind): SnowPoint[][] {
  const runs: SnowPoint[][] = [];
  let start = -1;
  for (let index = 0; index <= field.columns; index++) {
    const covered = index < field.columns && heightOf(field, index) > THINNEST;
    if (covered && start < 0) start = index;
    if (covered || start < 0) continue;
    let first = start;
    let last = index - 1;
    while (first <= last && isDrip(field, first, kind)) first++;
    while (last >= first && isDrip(field, last, kind)) last--;
    const run: SnowPoint[] = [];
    for (let column = first; column <= last; column++) run.push(pointAt(field, column, seed, kind));
    if (kind !== 'ground') {
      const atStart = first < END_REACH;
      const atEnd = last >= field.columns - END_REACH;
      if (field.hold > 0) {
        if (atStart) roundOver(run, 0, 1);
        if (atEnd) roundOver(run, run.length - 1, -1);
      } else if (run.length > CUSHION) {
        if (atStart) plump(run, 0, 1);
        if (atEnd) plump(run, run.length - 1, -1);
      }
    }
    if (run.length > 0) runs.push(run);
    start = -1;
  }
  return runs;
}

/**
 * Fills out an end of a stretch into a soft, full cushion. The snow itself thins to nothing towards an element's end,
 * which drawn as it is would look like a blade.
 */
function plump(run: SnowPoint[], end: number, inwards: -1 | 1): void {
  const inner = run[end + inwards * CUSHION]!;
  const height = inner.bottom - inner.top;
  for (let i = 0; i < CUSHION; i++) {
    const point = run[end + inwards * i]!;
    // Fuller than the arc of a circle, so that even the tip is plump.
    const round = Math.cbrt(1 - (1 - (i + 1) / (CUSHION + 1)) ** 3);
    // Rising gently all the way, or the cushion would show as a shelf beside the pile.
    const share = TIP_FULLNESS + ((1 - TIP_FULLNESS) * i) / CUSHION;
    point.top = Math.min(point.top, point.bottom - height * share * round);
  }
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

/** Thin snow trailing down a corner. Left out, the stretch ends in a full round lip. */
function isDrip(field: SnowField, column: number, kind: SurfaceKind): boolean {
  const drop = field.base[column]!;
  return kind !== 'ground' && drop > OVER_A_CORNER && heightOf(field, column) < Math.max(THIN_LIP, DRIP_SHARE * drop);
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
