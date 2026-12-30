/** Snow that stands far higher than it could ever gather sinks until it does not, or heaps would grow without end. */
import { heightOf } from '../geometry';
import { CELL, type Surface } from '../model';
import { markChanged, trim } from './field';

const HIGHEST = 1.45; // of the greatest depth that snow gathers by itself: a heap may stand this high,
const SPARE = 10; // and this many px higher
const LOWEST = 0.35; // of the greatest depth on the surface: where little gathers, a heap may still be this high
const SINKS_IN = 3; // s in which most of what is too high has gone
const SETTLED = 0.1; // px too small to see

/** Lets what is too high sink for `dt` seconds. Returns the area lost. */
export function sink(surface: Surface, dt: number): number {
  const field = surface.field;
  if (!field) return 0;
  const { columns, cap, ceiling, depth } = field;
  let deepest = 0;
  for (let column = 0; column < columns; column++) deepest = Math.max(deepest, cap[column]!);
  const share = 1 - Math.exp(-dt / SINKS_IN);
  let lost = 0;
  for (let column = 0; column < columns; column++) {
    const excess = heightOf(field, column) - SPARE - HIGHEST * Math.max(cap[column]!, LOWEST * deepest);
    // What balls stand in holds them up.
    if (excess < SETTLED || ceiling[column]! < Infinity) continue;
    const gone = Math.min(depth[column]!, excess * share);
    depth[column]! -= gone;
    trim(field, column);
    lost += gone * CELL;
  }
  if (lost > 0) markChanged(field);
  return lost;
}
