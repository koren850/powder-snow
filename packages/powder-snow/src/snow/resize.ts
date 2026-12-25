/** Fitting lying snow to an element that has changed its size (architecture, section 3.4). */
import { clamp } from '../math';
import type { SnowField } from '../model';
import { columnSum, createField, markChanged, remember } from './field';

const LEAST_REST = 8; // columns, 24 px, that must be left beside the balls to take up a change of size
const EASES_OVER = 8; // columns from a ball over which its snow goes from none of a change in depth to all of it

/** Fits a field to a new size, keeping its total area. Its capacity must then be worked out again. */
export function layoutField(field: SnowField, width: number, radius: number): void {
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
    }
    const source = column < kept ? column : kept + (column - kept + 0.5) * stretch - 0.5;
    fresh.depth[column] = valueBetween(field.depth, source);
    fresh.firm[column] = valueBetween(field.firm, source);
    fresh.packed[column] = valueBetween(field.packed, source);
    fresh.bonded[column] = valueBetween(field.bonded, source);
  }

  const after = columnSum(fresh.depth);
  // Every sample may have fallen between the snow: then lay it out evenly rather than lose it.
  if (after > 0) spreadChange(fresh, amount, after);
  else fresh.depth.fill(amount / fresh.columns);

  const { columns, base, depth, firm, packed, bonded, cap, room, late, ceiling, roof, flow, passing, before } = fresh;
  Object.assign(field, { columns, base, depth, firm, packed, bonded, cap, room, late, ceiling, roof, flow });
  Object.assign(field, { passing, before });
  markChanged(field);
  remember(field); // snow that is fitted to a new size has not moved
}

/**
 * Makes the snow deeper or thinner until its depths add up to `amount` again, and not to `after`. The balls and the
 * snow close to them stay as they are: raised there, it would count as snow lying on the balls.
 */
function spreadChange(field: SnowField, amount: number, after: number): void {
  const share = distanceFromBalls(field).map((distance) => Math.min(1, distance / EASES_OVER));
  let takesPart = 0;
  for (let column = 0; column < field.columns; column++) takesPart += field.depth[column]! * share[column]!;
  // Where the balls leave too little to change, all of it has to.
  const enough = takesPart > 0 && amount - after > -takesPart;
  const change = (amount - after) / (enough ? takesPart : after);
  for (let column = 0; column < field.columns; column++) {
    const factor = 1 + change * (enough ? share[column]! : 1);
    field.depth[column]! *= factor;
    field.firm[column]! *= factor;
    field.packed[column]! *= factor;
    field.bonded[column]! *= factor;
  }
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
