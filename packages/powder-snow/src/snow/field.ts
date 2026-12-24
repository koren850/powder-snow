/**
 * The column arrays of lying snow, and reading and changing single spots in them.
 * Column `i` covers CELL px from `surface.x + start + i * CELL`; its values are those at its middle.
 */
import { HANDLED_GIVE, heightOf, roundedTop } from '../geometry';
import { clamp } from '../math';
import { CELL, SHAKEN, type SnowField, type Surface } from '../model';

// Read once: the test runner looks an import up again at every call, and these are the hottest loops.
const height = heightOf;

export const LIP = 6; // px of snow that can hang past each end of an element
const REPOSE = 0.9; // rise per px that snow coming down can lie on: 42 degrees
const LONGEST_RUN = 200; // columns that it runs down at most, 600 px
const ROOM = 0.5; // px under a ball with less than which a column counts as full
const SOFT_REACH = 2; // a heap of area A reaches at least sqrt(2 A) each way, gentler than snow can stand

export function createField(width: number, radius: number): SnowField {
  const columns = Math.ceil((width + 2 * LIP) / CELL);
  const base = new Float64Array(columns);
  for (let column = 0; column < columns; column++) {
    base[column] = roundedTop(width, radius, -LIP + (column + 0.5) * CELL);
  }
  return {
    start: -LIP,
    columns,
    base,
    depth: new Float64Array(columns),
    firm: new Float64Array(columns),
    packed: new Float64Array(columns),
    give: HANDLED_GIVE,
    yields: 0,
    bonded: new Float64Array(columns),
    hold: 0,
    freezing: false,
    cap: new Float64Array(columns).fill(Infinity), // until setCapacity works it out
    ceiling: new Float64Array(columns).fill(Infinity),
    flow: new Float64Array(columns),
    flux: 0,
    passing: new Float32Array(columns),
    awake: false,
    version: 0,
    before: new Float64Array(columns),
    versionBefore: 0,
  };
}

/** Fits a field to a new size, keeping its total area. Its capacity must then be worked out again. */
export function layoutField(field: SnowField, width: number, radius: number): void {
  const fresh = createField(width, radius);
  const amount = columnSum(field.depth);
  for (let column = 0; column < fresh.columns; column++) {
    const source = ((column + 0.5) / fresh.columns) * field.columns - 0.5;
    fresh.depth[column] = valueBetween(field.depth, source);
    fresh.firm[column] = valueBetween(field.firm, source);
    fresh.packed[column] = valueBetween(field.packed, source);
    fresh.bonded[column] = valueBetween(field.bonded, source);
  }

  const after = columnSum(fresh.depth);
  for (let column = 0; column < fresh.columns; column++) {
    if (after > 0) {
      fresh.depth[column]! *= amount / after;
      fresh.firm[column]! *= amount / after;
      fresh.packed[column]! *= amount / after;
    } else {
      // Every sample fell between the snow, so lay it out evenly rather than lose it.
      fresh.depth[column] = amount / fresh.columns;
    }
  }

  const { columns, base, depth, firm, packed, bonded, cap, ceiling, flow, passing, before } = fresh;
  Object.assign(field, { columns, base, depth, firm, packed, bonded, cap, ceiling, flow, passing, before });
  markChanged(field);
  remember(field); // snow that is fitted to a new size has not moved
}

/** The column under world position `x`, or -1 outside the field. */
export function columnAt(surface: Surface, x: number): number {
  const field = surface.field;
  if (!field) return -1;
  const column = Math.floor((x - surface.x - field.start) / CELL);
  return column >= 0 && column < field.columns ? column : -1;
}

/** World x of the middle of a column. */
export function columnX(surface: Surface, column: number): number {
  return surface.x + surface.field!.start + (column + 0.5) * CELL;
}

/** World y of the snow top, or Infinity outside the field. */
export function topAt(surface: Surface, x: number): number {
  const column = columnAt(surface, x);
  return column < 0 ? Infinity : columnTop(surface, column);
}

/** World y of the snow top in a column that exists. */
export function columnTop(surface: Surface, column: number): number {
  const field = surface.field!;
  return surface.y + field.base[column]! - height(field, column);
}

/** How high every column stands. */
export function heightsOf(field: SnowField): Float64Array {
  return field.depth.map((depth, column) => depth - field.packed[column]! * field.give);
}

/** Call before a step, so that the snow can be drawn on its way from here to where the step leaves it. */
export function remember(field: SnowField): void {
  if (field.versionBefore === field.version) return;
  for (let column = 0; column < field.columns; column++) field.before[column] = height(field, column);
  field.versionBefore = field.version;
}

/** The amount of this column's snow that lies below `height`: the dense part counts as lying at the bottom. */
export function amountBelow(field: SnowField, column: number, height: number): number {
  const squeezed = field.packed[column]! * (1 - field.give);
  return height >= squeezed ? height + field.packed[column]! * field.give : height / (1 - field.give);
}

/** Keeps the parts of a column within it after snow has left its top. */
export function trim(field: SnowField, column: number): void {
  if (field.firm[column]! > field.depth[column]!) field.firm[column] = field.depth[column]!;
  if (field.packed[column]! > field.depth[column]!) field.packed[column] = field.depth[column]!;
  if (field.bonded[column]! > field.depth[column]!) field.bonded[column] = field.depth[column]!;
}

/** How high the pressed snow of a column stands, px. */
export function firmHeight(field: SnowField, column: number): number {
  const firm = field.firm[column]!;
  return firm - Math.min(firm, field.packed[column]!) * field.give;
}

/** How much of `amount` leaving the top of a column is dense snow: none while there is light snow to take. */
export function packedIn(field: SnowField, column: number, amount: number): number {
  return Math.max(0, amount - (field.depth[column]! - field.packed[column]!));
}

/**
 * Slides snow from one column to another. What is dense of it arrives dense, so that no height is made or lost on the
 * way: it would slide to and fro for ever. It arrives loose, as pressed snow that slides has broken up.
 */
export function shift(field: SnowField, from: number, to: number, amount: number): void {
  const packed = packedIn(field, from, amount);
  field.depth[from]! -= amount;
  field.depth[to]! += amount;
  field.packed[from]! -= packed;
  field.packed[to]! += packed;
  trim(field, from);
}

/** World y that a ball rests on in this column (architecture, section 4.4). */
export function supportAt(surface: Surface, column: number, sink: number): number {
  const field = surface.field;
  if (!field || column < 0 || column >= field.columns) return Infinity;
  const depth = field.depth[column]!;
  // Past the ends of an element there is nothing to rest on until snow hangs there.
  const x = columnX(surface, column) - surface.x;
  if (depth <= 0 && (x < 0 || x > surface.width)) return Infinity;
  const loose = height(field, column) - firmHeight(field, column);
  // Snow that compacts yields by packing (physics/crush.ts), so nothing sinks into it without moving it.
  const into = field.yields > 0 ? 0 : Math.min(loose, sink);
  return surface.y + field.base[column]! - height(field, column) + into;
}

/**
 * World x where snow that comes down at `x` ends up. On a face too steep to lie on it runs down to where it can, and
 * past a ball in its way, or snow caught between a ball and a wall could only grow upwards. A slide moves snow that
 * is already lying too slowly for this: a ball that bursts at a wall lays a hundred crumbs in one step.
 */
export function restingX(surface: Surface, x: number, steepness: number): number {
  const field = surface.field;
  let column = columnAt(surface, x);
  if (!field || column < 0) return x;
  const start = column;
  column = openNear(field, column);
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

/** Whether a ball leaves no room for more snow in this column. */
function isFull(field: SnowField, column: number): boolean {
  return column >= 0 && column < field.columns && height(field, column) > field.ceiling[column]! - ROOM;
}

/**
 * The column itself, or under a ball the lower of the open ones to its left and right. Left to spread from where there
 * is no room, snow would fill the gap between a ball and a wall to any height.
 */
function openNear(field: SnowField, column: number): number {
  if (!isFull(field, column)) return column;
  let left = column;
  let right = column;
  while (isFull(field, left)) left--;
  while (isFull(field, right)) right++;
  if (left < 0) return right < field.columns ? right : column;
  if (right >= field.columns) return left;
  return height(field, left) < height(field, right) ? left : right;
}

/** The next open column that way if the snow would run down to it, otherwise -1. */
function stepDown(field: SnowField, column: number, side: -1 | 1, steepness: number): number {
  let next = column + side;
  while (isFull(field, next)) next += side;
  if (next < 0 || next >= field.columns) return -1;
  return slopeTo(field, column, next) > REPOSE * steepness ? next : -1;
}

function slopeTo(field: SnowField, from: number, to: number): number {
  return (height(field, from) - height(field, to)) / (Math.abs(to - from) * CELL);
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
  const last = Math.min(field.columns - 1, Math.floor((x + reach - surface.x - field.start) / CELL));

  let left = area;
  // A ball's ceiling can fill some columns, so what they refuse is offered again to the others.
  for (let attempt = 0; attempt < 3 && left > 1e-9; attempt++) {
    let weights = 0;
    for (let column = first; column <= last; column++) {
      if (height(field, column) < field.ceiling[column]!) weights += roundWeight(columnX(surface, column) - x, reach);
    }
    if (weights <= 0) break;

    const perWeight = left / weights / CELL;
    for (let column = first; column <= last; column++) {
      const free = field.ceiling[column]! - height(field, column);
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
  return left > 1e-9 ? left : 0;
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
  const first = Math.max(0, Math.floor((x - reach - surface.x - field.start) / CELL));
  const last = Math.min(field.columns - 1, Math.floor((x + reach - surface.x - field.start) / CELL));

  let within = 0;
  for (let column = first; column <= last; column++) {
    within += field.depth[column]! * CELL * roundWeight(columnX(surface, column) - x, reach);
  }
  if (within <= 0) return 0;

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

/** All snow belonging to a field, including what the wind has lifted and not yet put down. */
export function totalArea(field: SnowField): number {
  return columnSum(field.depth) * CELL + field.flux;
}

/**
 * Sets off what hangs between the angles at which snow starts and stops: call where something touches the snow.
 * Takes the columns touched; their neighbours feel it too.
 */
function shake(field: SnowField, first: number, last: number): void {
  const { flow } = field;
  for (let edge = Math.max(0, first - 2); edge <= Math.min(field.columns - 2, last + 1); edge++) {
    if (flow[edge] === 0) flow[edge] = SHAKEN;
  }
}

/** Call after changing the shape: it must be painted again and may now be too steep. */
export function markChanged(field: SnowField): void {
  field.version++;
  field.awake = true;
  field.freezing = true;
}

/** 1 in the middle, falling smoothly to 0 at `reach`: the profile of every heap and hollow. */
function roundWeight(distance: number, reach: number): number {
  return Math.abs(distance) < reach ? 0.5 + 0.5 * Math.cos((Math.PI * distance) / reach) : 0;
}

function columnSum(values: Float64Array): number {
  let sum = 0;
  for (let column = 0; column < values.length; column++) sum += values[column]!;
  return sum;
}

function valueBetween(values: Float64Array, position: number): number {
  const at = clamp(position, 0, values.length - 1);
  const index = Math.floor(at);
  const next = Math.min(values.length - 1, index + 1);
  return values[index]! + (values[next]! - values[index]!) * (at - index);
}
