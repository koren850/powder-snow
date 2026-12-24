/**
 * The column arrays of lying snow, and reading and changing single spots in them.
 * Column `i` covers CELL px from `surface.x + start + i * CELL`; its values are those at its middle.
 */
import { HANDLED_GIVE, heightOf, lyingOn, roundedTop } from '../geometry';
import { clamp } from '../math';
import { CELL, SHAKEN, type SnowField, type Surface } from '../model';
import { REPOSE } from './repose';

// Read once: the test runner looks an import up again at every call, and these are the hottest loops.
const height = heightOf;

export const LIP = 6; // px of snow that can hang past each end of an element
const LONGEST_RUN = 200; // columns that it runs down at most, 600 px
const SOFT_REACH = 2; // a heap of area A reaches at least sqrt(2 A) each way, gentler than snow can stand
const DUST = 1e-9; // px² too small to be anything but rounding
const LEAST_REST = 8; // columns, 24 px, that must be left beside the balls to take up a change of size
const FULL = 1e-6; // px short of the ball above at which a column counts as full

/** `lip` is how far the snow can hang past each end: not at all on the ground, which ends at the sides of the page. */
export function createField(width: number, radius: number, lip = LIP): SnowField {
  const columns = Math.ceil((width + 2 * lip) / CELL);
  const base = new Float64Array(columns);
  for (let column = 0; column < columns; column++) {
    base[column] = roundedTop(width, radius, -lip + (column + 0.5) * CELL);
  }
  return {
    start: -lip,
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
    room: new Float64Array(columns).fill(Infinity),
    late: new Float64Array(columns),
    walled: [false, false],
    ceiling: new Float64Array(columns).fill(Infinity),
    roof: new Float64Array(columns),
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

  const { columns, base, depth, firm, packed, bonded, cap, room, late, ceiling, roof, flow, passing, before } = fresh;
  Object.assign(field, { columns, base, depth, firm, packed, bonded, cap, room, late, ceiling, roof, flow });
  Object.assign(field, { passing, before });
  markChanged(field);
  remember(field); // snow that is fitted to a new size has not moved
}

/** The first columns of a field, as far as balls stand in them and there is room for more beside in either size. */
function columnsWithBalls(field: SnowField, columns: number): number {
  let last = Math.min(field.columns, columns) - LEAST_REST;
  while (last > 0 && field.ceiling[last - 1] === Infinity) last--;
  return Math.max(0, last);
}

/** The column under world position `x`, or -1 outside the field. */
export function columnAt(surface: Surface, x: number): number {
  const field = surface.field;
  if (!field) return -1;
  const column = Math.floor((x - surface.x - field.start) / CELL);
  // What has been stopped at the right side of the page is over the last column, not past it.
  if (surface.kind === 'ground' && x === surface.x + surface.width) return field.columns - 1;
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

/** Whether the snow stands higher than world `y` in any column from `first` to `last`. */
export function standsAbove(surface: Surface, y: number, first: number, last: number): boolean {
  for (let column = first; column <= last; column++) if (columnTop(surface, column) < y) return true;
  return false;
}

/** How high the snow of every column stands, without any ball under it. */
export function heightsOf(field: SnowField): Float64Array {
  const heights = new Float64Array(field.columns);
  for (let column = 0; column < field.columns; column++) {
    heights[column] = field.depth[column]! - field.packed[column]! * field.give;
  }
  return heights;
}

/** Call before a step, so that the snow can be drawn on its way from here to where the step leaves it. */
export function remember(field: SnowField): void {
  if (field.versionBefore === field.version) return;
  for (let column = 0; column < field.columns; column++) field.before[column] = height(field, column);
  field.versionBefore = field.version;
}

/** How high the snow of a column stands without what lies on a ball there: what the ball itself stands in. */
export function heightUnder(field: SnowField, column: number): number {
  return Math.min(field.depth[column]! - field.packed[column]! * field.give, field.ceiling[column]!);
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
  const loose = heightUnder(field, column) - firmHeight(field, column);
  // Snow that compacts yields by packing (physics/crush.ts), so nothing sinks into it without moving it.
  const into = field.yields > 0 ? 0 : Math.min(loose, sink);
  return surface.y + field.base[column]! - heightUnder(field, column) + into;
}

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
  const last = Math.min(field.columns - 1, Math.floor((x + reach - surface.x - field.start) / CELL));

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
  const first = Math.max(0, Math.floor((x - reach - surface.x - field.start) / CELL));
  const last = Math.min(field.columns - 1, Math.floor((x + reach - surface.x - field.start) / CELL));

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
