/** Laying snow down as a heap, and taking it off: cut level, or scooped out as a hollow. */
import { heightOf } from '../geometry';
import { CELL, type SnowField, type Surface } from '../model';
import { amountBelow, entryOf, isCovered, roomToEnter } from './around-balls';
import { columnAt, columnX, firstColumn, lastColumn, markChanged, shake, trim } from './field';
import { REPOSE } from './repose';

// Read once: the test runner looks an import up again at every call, and these are the hottest loops.
const height = heightOf;

const LONGEST_RUN = 200; // columns that snow runs down at most, 600 px
const SOFT_REACH = 2; // a heap of area A reaches at least sqrt(2 A) each way, gentler than snow can stand
const DUST = 1e-9; // px² too small to be anything but rounding

/**
 * World x where snow that comes down at `x` ends up. On a face too steep to lie on it runs down to where it can. A
 * slide moves snow that is already lying too slowly for this: a ball that bursts at a wall lays a hundred crumbs in one
 * step.
 */
export function restingX(surface: Surface, x: number, steepness: number): number {
  const field = surface.field;
  let column = columnAt(surface, x);
  if (!field || column < 0) return x;
  const start = column;
  for (let hop = 0; hop < LONGEST_RUN; hop++) {
    const left = stepDown(field, column, -1, steepness);
    const right = stepDown(field, column, 1, steepness);
    if (left < 0 && right < 0) break;
    // The steeper way, and on a point to whichever side the snow came down.
    const goLeft = right < 0 || (left >= 0 && slopeTo(field, column, left) > slopeTo(field, column, right));
    column = goLeft ? left : right;
  }
  return column === start ? x : columnX(surface, column);
}

/** The next column that way if the snow would run down to it, otherwise -1. */
function stepDown(field: SnowField, column: number, side: -1 | 1, steepness: number): number {
  const next = column + side;
  if (next < 0 || next >= field.columns) return -1;
  return slopeTo(field, column, next) > REPOSE * steepness ? next : -1;
}

function slopeTo(field: SnowField, from: number, to: number): number {
  return (height(field, from) - entryOf(field, to)) / CELL;
}

/**
 * Lays `area` of loose snow as a round heap about `spread` px each way: `dense` if it has been handled, such as what a
 * tool has pushed or a ball was made of. Returns the area that did not fit.
 */
export function addSnow(surface: Surface, x: number, area: number, spread: number, dense = false): number {
  if (area <= 0 || columnAt(surface, x) < 0) return Math.max(0, area);
  const field = surface.field!;
  const room = dense ? 1 - field.give : 1; // px of height for every px of snow
  const reach = Math.max(spread, Math.sqrt(SOFT_REACH * area * room)) + CELL;
  const first = Math.max(0, columnAt(surface, Math.max(x - reach, columnX(surface, 0))));
  const last = lastColumn(surface, x + reach);

  let left = area;
  // Some columns can be full up to a ball, so what they refuse is offered again to the others.
  for (let attempt = 0; attempt < 3 && left > DUST; attempt++) {
    const crest = crestBetween(field, first, last);
    let weights = 0;
    for (let column = first; column <= last; column++) {
      if (roomFor(field, column, crest) > 0) weights += roundWeight(columnX(surface, column) - x, reach);
    }
    if (weights <= 0) break;

    const perWeight = left / weights / CELL;
    for (let column = first; column <= last; column++) {
      const free = roomFor(field, column, crest);
      if (free <= 0) continue;
      const added = Math.min(free / room, perWeight * roundWeight(columnX(surface, column) - x, reach));
      field.depth[column]! += added;
      if (dense) field.packed[column]! += added;
      left -= added * CELL;
    }
  }
  if (left < area) {
    shake(field, first, last);
    markChanged(field);
  }
  // Rounding leaves dust of 1e-13 px²; handed back, each speck would fly off as a crumb.
  return left > DUST ? left : 0;
}

/** Px of snow that a column can take from a heap whose top is at `crest`. Snow higher than a ball also lies on it. */
function roomFor(field: SnowField, column: number, crest: number): number {
  const room = roomToEnter(field, column);
  if (field.ceiling[column] === Infinity) return room;
  return room < Infinity || isCovered(field, column) || entryOf(field, column) < crest ? room : 0;
}

/** The highest snow in these columns. */
function crestBetween(field: SnowField, first: number, last: number): number {
  let crest = 0;
  for (let column = first; column <= last; column++) crest = Math.max(crest, height(field, column));
  return crest;
}

/** Cuts a column down to world height `y`, leaving the rest pressed. Returns the area taken. */
export function takeAbove(surface: Surface, column: number, y: number): number {
  const field = surface.field;
  if (!field || column < 0 || column >= field.columns) return 0;
  const kept = amountBelow(field, column, Math.max(0, surface.y + field.base[column]! - y));
  const taken = field.depth[column]! - kept;
  if (taken <= 0) return 0;
  field.depth[column] = kept;
  field.firm[column] = kept;
  trim(field, column);
  shake(field, column, column);
  markChanged(field);
  return taken * CELL;
}

/**
 * The same, but what is left stays as loose as it was: a tool stirs snow, it does not press it. Called firm, a heap it
 * cut would stand as a cliff ever after.
 */
export function cutAbove(surface: Surface, column: number, y: number): number {
  const field = surface.field!;
  const firm = field.firm[column]!;
  const taken = takeAbove(surface, column, y);
  if (taken > 0) field.firm[column] = Math.min(firm, field.depth[column]!);
  return taken;
}

/** Scoops a soft hollow around `x`. Returns the area taken, at most `area`. */
export function takeNear(surface: Surface, x: number, halfWidth: number, area: number): number {
  const field = surface.field;
  if (!field || area <= 0) return 0;
  const reach = halfWidth + CELL;
  const first = firstColumn(surface, x - reach);
  const last = lastColumn(surface, x + reach);

  let within = 0;
  for (let column = first; column <= last; column++) {
    within += field.depth[column]! * CELL * roundWeight(columnX(surface, column) - x, reach);
  }
  // Of a trace of snow the share below would be infinite.
  if (within <= DUST) return 0;

  let taken = 0;
  for (let column = first; column <= last; column++) {
    const share = Math.min(1, (area / within) * roundWeight(columnX(surface, column) - x, reach));
    const removed = field.depth[column]! * share;
    field.depth[column]! -= removed;
    trim(field, column);
    taken += removed * CELL;
  }
  if (taken > 0) {
    shake(field, first, last);
    markChanged(field);
  }
  return taken;
}

/** 1 in the middle, falling smoothly to 0 at `reach`: the profile of every heap and hollow. */
function roundWeight(distance: number, reach: number): number {
  return Math.abs(distance) < reach ? 0.5 + 0.5 * Math.cos((Math.PI * distance) / reach) : 0;
}
