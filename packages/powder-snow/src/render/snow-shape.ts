/** Turns the columns of a snow field into outlines to fill. Positions are relative to the surface. */
import { noise } from '../math';
import { CELL, type SnowField, type SurfaceKind } from '../model';

const THINNEST = 0.3; // px; less snow than this is not drawn
const SEAT = 1; // px the snow overlaps its surface, so that no gap shows between them
const WAVE = 1.4; // px the lower edge waves up and down
const WAVE_LENGTH = 13; // px between the waves of the lower edge
const FULL_WAVE_DEPTH = 6; // px of depth from which the lower edge waves fully

/** One column: where the snow starts and ends. */
export interface SnowPoint {
  x: number;
  top: number;
  bottom: number;
}

/** The column's snow, its depth averaged with its neighbours so that no steps or small nubs show. */
function pointAt(field: SnowField, index: number, seed: number, kind: SurfaceKind): SnowPoint {
  const depth = field.depth[index]!;
  const neighbour = (column: number) => {
    const other = field.depth[column] ?? 0;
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
  return { x, top: base - smoothed, bottom: base + (SEAT + wave) * fade };
}

/** One list of points for every unbroken stretch of snow, left to right. */
export function snowRuns(field: SnowField, seed: number, kind: SurfaceKind): SnowPoint[][] {
  const runs: SnowPoint[][] = [];
  let run: SnowPoint[] = [];
  for (let index = 0; index < field.columns; index++) {
    if (field.depth[index]! > THINNEST) {
      run.push(pointAt(field, index, seed, kind));
    } else if (run.length > 0) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length > 0) runs.push(run);
  return runs;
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
