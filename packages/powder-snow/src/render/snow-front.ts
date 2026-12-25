/**
 * How high lying snow stands in front of balls. The simulation is a slice through the snow: it knows what lies beside a
 * ball, under it and on it. Seen from the front, snow that is piled up to both sides of a ball also closes round it, and
 * the deeper it is, the more of the ball it hides.
 */
import { columnHeights, isHollow, lyingOn } from '../geometry';
import { CELL, type SnowField, type Surface, type SurfaceKind } from '../model';

const HOLLOW = 2.2; // half widths deep that snow lies open in front of a ball which nothing lies on: just past it
export const CLOSES = 0.2; // half widths of snow lying on the balls, on average, that fill this hollow up
const ROUNDED = 0.3; // half widths to each side over which the edge of snow that hangs over a ball is rounded

/** The snow in front of balls, by the surface it lies on; surfaces with no ball in their snow are left out. */
export type Fronts = ReadonlyMap<Surface, Float64Array>;

/** Worked out once a frame, for the snow and the balls alike. */
export function frontsOf(surfaces: readonly Surface[]): Fronts {
  const fronts = new Map<Surface, Float64Array>();
  for (const surface of surfaces) {
    const heights = surface.active && surface.field ? snowInFront(surface.field, surface.kind) : null;
    if (heights) fronts.set(surface, heights);
  }
  return fronts;
}

/**
 * The height of the snow in front, by column; where no ball stands, simply that of the snow. Null when no ball stands in
 * the snow at all.
 */
export function snowInFront(field: SnowField, kind: SurfaceKind): Float64Array | null {
  const { ceiling, columns } = field;
  let front: Float64Array | null = null;
  for (let first = 0; first < columns; first++) {
    if (ceiling[first] === Infinity) continue;
    let last = first;
    while (last + 1 < columns && ceiling[last + 1]! < Infinity) last++;
    front ??= columnHeights(field);
    closeRound(field, kind, front, first, last);
    first = last;
  }
  return front;
}

/** Works out the snow in front of the balls that stand side by side from one column to another. */
function closeRound(field: SnowField, kind: SurfaceKind, front: Float64Array, first: number, last: number): void {
  const half = (last - first + 2) / 2; // columns
  let top = -Infinity; // of the balls
  let lying = 0; // px on the balls, over all columns
  for (let column = first; column <= last; column++) {
    top = Math.max(top, field.roof[column]! - field.base[column]!);
    lying += lyingOn(field, column);
  }
  const covered = Math.min(1, lying / (last - first + 1) / (CLOSES * half * CELL));
  const level = Math.min(top, levelBeside(field, kind, front, first, last));
  const over = new Float64Array(last - first + 1);
  for (let column = first; column <= last; column++) {
    const across = (column - (first + last) / 2) / half;
    const hollow = HOLLOW * half * CELL * Math.sqrt(1 - across * across) * (1 - covered);
    const beside = Math.max(0, level - hollow + field.base[column]!);
    if (lyingOn(field, column) > 0 && !isHollow(field, column))
      over[column - first] = Math.max(0, front[column]! - beside);
    front[column] = beside;
  }
  if (covered === 0) return;
  // Snow that lies thick on a ball comes down over the front of it, however low the snow beside it is.
  const reach = Math.ceil(ROUNDED * half);
  over.forEach((_, index) => (front[first + index]! += covered * covered * meanAround(over, index, reach)));
}

function meanAround(values: Float64Array, index: number, reach: number): number {
  const near = values.subarray(Math.max(0, index - reach), index + reach + 1);
  return near.reduce((sum, value) => sum + value, 0) / near.length;
}

/** The lower of the snow to the left and to the right of these columns, above the top edge of the surface. */
function levelBeside(field: SnowField, kind: SurfaceKind, heights: Float64Array, first: number, last: number): number {
  // Past the end of an element there is nothing, and the side of the page holds the snow as high as it is.
  const outside = kind === 'ground' ? Infinity : -Infinity;
  const left = first > 0 ? heights[first - 1]! - field.base[first - 1]! : outside;
  const right = last < field.columns - 1 ? heights[last + 1]! - field.base[last + 1]! : outside;
  return Math.min(left, right);
}
