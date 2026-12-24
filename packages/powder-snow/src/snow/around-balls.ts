/**
 * Lying snow and the balls that stand in it (architecture, section 4.4). A column knows no balls, only two heights that
 * they leave in it, which physics/ceilings.ts works out afresh in every substep:
 *
 *     heightOf  ~~~~~~~~~  the top of the snow that lies on the ball
 *     roof      ---------  the top of the ball: what comes in from the side has to pass over it
 *                 ball
 *     ceiling   ---------  its underside: snow fills the room below it first
 *                 snow
 *     0         =========  the element
 *
 * Without a ball, `ceiling` is Infinity and `roof` means nothing. Where nothing can pass over a ball, as over one that a
 * hand drags, `roof` is no higher than `ceiling`. The amount of snow never depends on either: `depth` holds what is under
 * the ball and what is on it together.
 */
import { heightOf, lyingOn, ownHeight } from '../geometry';
import type { SnowField, Surface } from '../model';
import { columnX, firmHeight } from './field';

// Read once: the test runner looks an import up again at every call, and these are the hottest loops.
const height = heightOf;

const FULL = 1e-6; // px short of the ball above at which a column counts as full

/** How high the snow of a column stands without what lies on a ball there: what the ball itself stands in. */
export function heightUnder(field: SnowField, column: number): number {
  return Math.min(ownHeight(field, column), field.ceiling[column]!);
}

/** Whether snow lies on a ball in this column. */
export function isCovered(field: SnowField, column: number): boolean {
  return lyingOn(field, column) > 0;
}

/**
 * How high snow beside a column must stand to get into it. That is its own snow, unless this fills all the room under a
 * ball: then snow has to pass over the ball.
 */
export function entryOf(field: SnowField, column: number): number {
  const ceiling = field.ceiling[column]!;
  if (heightUnder(field, column) < ceiling - FULL) return height(field, column);
  return field.roof[column]! > ceiling ? Math.max(field.roof[column]!, height(field, column)) : Infinity;
}

/** Px of snow that can still get into this column by way of `entryOf`: only the room under a ball is limited. */
export function roomToEnter(field: SnowField, column: number): number {
  const under = field.ceiling[column]! - heightUnder(field, column);
  return under > FULL ? under : entryOf(field, column) < Infinity ? Infinity : 0;
}

/** The amount of this column's snow that lies below `level`: the dense part counts as lying at the bottom. */
export function amountBelow(field: SnowField, column: number, level: number): number {
  const ceiling = field.ceiling[column]!;
  const ball = isCovered(field, column) ? Math.max(0, field.roof[column]! - ceiling) : 0;
  // Between the underside of a ball and its top there is no snow.
  const height = level > ceiling && ball > 0 ? Math.max(ceiling, level - ball) : level;
  const squeezed = field.packed[column]! * (1 - field.give);
  return height >= squeezed ? height + field.packed[column]! * field.give : height / (1 - field.give);
}

/** World y that a ball rests on in this column (architecture, section 4.4). */
export function supportAt(surface: Surface, column: number, sink: number): number {
  const field = surface.field;
  if (!field || column < 0 || column >= field.columns) return Infinity;
  const depth = field.depth[column]!;
  // Past the ends of an element there is nothing to rest on until snow hangs there.
  const x = columnX(surface, column) - surface.x;
  if (depth <= 0 && (x < 0 || x > surface.width)) return Infinity;
  const loose = heightUnder(field, column) - firmHeight(field, column);
  // Snow that compacts yields by packing (physics/crush.ts), so nothing sinks into it without moving it.
  const into = field.yields > 0 ? 0 : Math.min(loose, sink);
  return surface.y + field.base[column]! - heightUnder(field, column) + into;
}

/** Px of snow that can leave a column at its top: of one with a ball in it, what lies on the ball. */
export function takeable(field: SnowField, column: number): number {
  return isCovered(field, column) ? lyingOn(field, column) : field.depth[column]!;
}
