/**
 * The bank of snow in front of whatever is pushing it (architecture, section 5). It is a bow wave: highest against
 * the pushing face, and falling in one curve to the snow ahead. What there is to lay decides how far it reaches, so
 * nothing lands further ahead than it must.
 */
import { heightOf } from '../geometry';
import { clamp } from '../math';
import { CELL, SHAKEN, type Surface } from '../model';
import { columnAt, columnX, markChanged } from './field';

const SEARCH = 14; // halvings at most
const CLOSE_ENOUGH = 0.02; // of the toe's distance; the area is made exact afterwards
const PAST_THE_END = 64; // px beyond twice the way to the end that a bank is worked out, which bounds the search

export interface Pour {
  from: number; // world x of the pushing face
  direction: -1 | 1;
  area: number; // px² to lay down
  floor: number; // height left at the foot of the face
  before: Float64Array; // heights of the snow it is pushed into
  height: number; // px that the crest stands above that snow
  lean: number; // rise per px of the side against the face
}

/**
 * Lays the bank. Returns the area that found no room: what would have lain past the end of an element, or under a
 * ball with nowhere else to go.
 */
export function pourBank(surface: Surface, pour: Pour): number {
  const field = surface.field!;
  const { area, direction } = pour;
  const start = Math.ceil((pour.from - surface.x - field.start) / CELL - 0.5);
  const first = direction > 0 ? start : start - 1;

  const end = surface.x + field.start + (direction > 0 ? field.columns * CELL : 0);
  const longest = 2 * Math.max(0, (end - pour.from) * direction) + PAST_THE_END;
  let short = 0;
  let long = Math.min(longest, 8);
  while (long < longest && roomUnder(surface, pour, first, long, area) < area) {
    short = long;
    long = Math.min(longest, long * 2);
  }
  const fits = long < longest || roomUnder(surface, pour, first, long, area) >= area;
  for (let halving = 0; fits && halving < SEARCH && long - short > CLOSE_ENOUGH * long; halving++) {
    const middle = (short + long) / 2;
    if (roomUnder(surface, pour, first, middle, area) < area) short = middle;
    else long = middle;
  }
  const room = roomUnder(surface, pour, first, long, Infinity);
  if (room <= 0) return area;
  const inside = fill(surface, pour, first, long, Math.min(1, area / room));
  if (inside > 0) markChanged(field);
  const left = area - inside;
  return left > 1e-9 ? left : 0;
}

/** The area between the snow and a bank `length` px long, counted until there is `enough`. */
function roomUnder(surface: Surface, pour: Pour, first: number, length: number, enough: number): number {
  let room = 0;
  for (let column = first; room < enough && covers(surface, pour, column, length); column += pour.direction) {
    room += gapUnder(surface, pour, column, length) * CELL;
  }
  return room;
}

/** Fills that `share` of the room under the bank, and returns the area that was laid inside the field. */
function fill(surface: Surface, pour: Pour, first: number, length: number, share: number): number {
  const { depth, flow, columns } = surface.field!;
  let laid = 0;
  for (let column = first; covers(surface, pour, column, length); column += pour.direction) {
    const rise = gapUnder(surface, pour, column, length) * share;
    // What would lie past the end of an element is left for the caller to drop.
    if (rise <= 0 || column < 0 || column >= columns) continue;
    depth[column]! += rise;
    laid += rise * CELL;
    if (column < columns - 1 && flow[column] === 0) flow[column] = SHAKEN;
    if (column > 0 && flow[column - 1] === 0) flow[column - 1] = SHAKEN;
  }
  return laid;
}

/** Px from the pushing face to the middle of a column. */
function along(surface: Surface, { from, direction }: Pour, column: number): number {
  return Math.max(0, (surface.x + surface.field!.start + (column + 0.5) * CELL - from) * direction);
}

/** Whether a bank of this length reaches the column. Past the end of an element it does; past a wall it does not. */
function covers(surface: Surface, pour: Pour, column: number, length: number): boolean {
  const inside = column >= 0 && column < surface.field!.columns;
  return along(surface, pour, column) < length && (inside || surface.kind !== 'ground');
}

/** Px of room between the snow of a column and the bank above it. */
function gapUnder(surface: Surface, pour: Pour, column: number, length: number): number {
  const field = surface.field!;
  const { ceiling, columns } = field;
  const { floor, before, height, lean } = pour;
  // Past the end of an element the bank goes on in the air, over snow no deeper than at the edge.
  const at = clamp(column, 0, columns - 1);
  const distance = along(surface, pour, column);
  const bow = before[at]! + height * (1 - (distance / length) ** 2);
  const top = Math.min(bow, floor + lean * (distance + CELL / 2), ceiling[at]!);
  return Math.max(0, top - heightOf(field, at));
}

/** The area standing above `before` in the bank that begins at world x `from`. */
export function bankArea(surface: Surface, before: Float64Array, from: number, direction: -1 | 1): number {
  const field = surface.field!;
  const { columns } = field;
  const column = columnAt(surface, from);
  if (column < 0) return 0;
  let area = 0;
  let gap = 0;
  for (let at = column; at >= 0 && at < columns && gap < 4; at += direction) {
    if ((columnX(surface, at) - from) * direction < 0) continue;
    const above = heightOf(field, at) - before[at]!;
    if (above > 0.5) {
      area += above * CELL;
      gap = 0;
    } else gap++;
  }
  return area;
}
