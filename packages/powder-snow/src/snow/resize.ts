/** Fitting lying snow to an element that has changed its size (architecture, section 3.4). */
import { clamp } from '../math';
import type { SnowField } from '../model';
import { columnSum, createField, markChanged, remember } from './field';

const LEAST_REST = 1; // columns that must be left beside the balls to take up a change of size
const EASES_OVER = 8; // columns from a ball over which its snow goes from none of a change in depth to all of it
// Snow away from the balls gets no higher than this many times the average depth, and on average no shallower than that
// depth divided by it, unless an even change does so.
const MOST_UNEVEN = 1.5;
const ROUNDING = 1e-9; // of the snow

/**
 * Fits a field to a new size, keeping its total area. Its capacity must then be worked out again. Returns how many times
 * as deep the snow under the balls is now, which mostly is 1: they have to be moved with it.
 */
export function layoutField(field: SnowField, width: number, radius: number): number {
  const fresh = createField(width, radius, -field.start);
  const amount = columnSum(field.depth);
  // Balls keep their distance from the left end, so the snow they lie in and under keeps its columns, and only what is
  // right of them stretches. Stretched as well, it would no longer fit round them.
  const kept = columnsWithBalls(field, fresh.columns);
  const stretch = (field.columns - kept) / (fresh.columns - kept);
  for (let column = 0; column < fresh.columns; column++) {
    if (column < kept) {
      fresh.ceiling[column] = field.ceiling[column]!;
      fresh.roof[column] = field.roof[column]!;
      fresh.gap[column] = field.gap[column]!;
    }
    const source = column < kept ? column : kept + (column - kept + 0.5) * stretch - 0.5;
    fresh.depth[column] = valueBetween(field.depth, source);
    fresh.firm[column] = valueBetween(field.firm, source);
    fresh.packed[column] = valueBetween(field.packed, source);
    fresh.bonded[column] = valueBetween(field.bonded, source);
  }

  const after = columnSum(fresh.depth);
  // Every sample may have fallen between the snow: then lay it out evenly rather than lose it.
  const underBalls = after > 0 ? spreadChange(fresh, amount, after) : 1;
  if (after <= 0) fresh.depth.fill(amount / fresh.columns);

  const { columns, base, depth, firm, packed, bonded, cap, room, late, ceiling, roof, gap, flow, passing, before } =
    fresh;
  Object.assign(field, { columns, base, depth, firm, packed, bonded, cap, room, late, ceiling, roof, gap });
  Object.assign(field, { flow, passing, before, capacityOf: '' });
  markChanged(field);
  remember(field); // snow that is fitted to a new size has not moved
  return underBalls;
}

/**
 * Makes the snow deeper or thinner until its depths add up to `amount` again, and not to `after`. The balls and the
 * snow close to them stay as they are, as far as the rest can take up the change without standing in towers or being
 * swept bare. What is then left over changes the snow under the balls too. Returns how many times as deep that is now.
 */
function spreadChange(field: SnowField, amount: number, after: number): number {
  const { columns, depth, firm, packed, bonded, ceiling, roof } = field;
  const share = distanceFromBalls(field).map((distance) => Math.min(1, distance / EASES_OVER));
  let free = 0; // depth that takes part in the change, of `after`
  let highest = 0; // of it
  for (let column = 0; column < columns; column++) {
    free += depth[column]! * share[column]!;
    highest = Math.max(highest, depth[column]! * share[column]!);
  }
  const even = amount / after;
  const near = after - free; // depth that is close to balls
  let [away, atBalls] = [even, even];
  if (free > 0 && near > ROUNDING * after) {
    // Counted from how the snow lies and not from this change: a window that is dragged makes a hundred small ones.
    const average = amount / columns;
    const least = average / MOST_UNEVEN / (free / columnSum(share));
    const most = (average * MOST_UNEVEN) / highest;
    const wanted = 1 + (amount - after) / free;
    away = clamp(wanted, Math.min(even, least), Math.max(even, most));
    atBalls = away === wanted ? 1 : (amount - away * free) / near;
  }
  for (let column = 0; column < columns; column++) {
    const factor = atBalls + (away - atBalls) * share[column]!;
    depth[column]! *= factor;
    firm[column]! *= factor;
    packed[column]! *= factor;
    bonded[column]! *= factor;
    // The underside of a ball goes with the snow under it: more snow would otherwise count as lying on the ball.
    if (ceiling[column] === Infinity) continue;
    const raised = ceiling[column]! * (factor - 1);
    ceiling[column]! += raised;
    roof[column]! += raised;
  }
  return atBalls;
}

/** For every column, how many columns away the nearest one with a ball in it is. */
function distanceFromBalls({ columns, ceiling }: SnowField): Float64Array {
  const distances = new Float64Array(columns);
  let distance = Infinity;
  for (let column = 0; column < columns; column++) {
    distance = ceiling[column] === Infinity ? distance + 1 : 0;
    distances[column] = distance;
  }
  distance = Infinity;
  for (let column = columns - 1; column >= 0; column--) {
    distance = Math.min(distance + 1, distances[column]!);
    distances[column] = distance;
  }
  return distances;
}

/** The first columns of a field, as far as balls stand in them and there is room for more beside in either size. */
function columnsWithBalls(field: SnowField, columns: number): number {
  let last = Math.min(field.columns, columns) - LEAST_REST;
  while (last > 0 && field.ceiling[last - 1] === Infinity) last--;
  return Math.max(0, last);
}

/** The value at a position between two columns. */
function valueBetween(values: Float64Array, position: number): number {
  const at = clamp(position, 0, values.length - 1);
  const index = Math.floor(at);
  const next = Math.min(values.length - 1, index + 1);
  return values[index]! + (values[next]! - values[index]!) * (at - index);
}
