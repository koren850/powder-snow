/**
 * The columns of lying snow: making them, finding the one at a place, and the few changes that all others are made of.
 * Column `i` covers CELL px from `surface.x + start + i * CELL`; its values are those at its middle.
 */
import { HANDLED_GIVE, heightOf, ownHeight, roundedTop } from '../geometry';
import { clamp } from '../math';
import { CELL, SHAKEN, type SnowField, type Surface } from '../model';

// Read once: the test runner looks an import up again at every call, and these are the hottest loops.
const height = heightOf;

export const LIP = 6; // px of snow that can hang past each end of an element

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
    capacityOf: '',
    walled: [false, false],
    ceiling: new Float64Array(columns).fill(Infinity),
    roof: new Float64Array(columns),
    gap: new Float64Array(columns),
    flow: new Float64Array(columns),
    flux: 0,
    passing: new Float32Array(columns),
    awake: false,
    version: 0,
    before: new Float64Array(columns),
    versionBefore: 0,
  };
}

/** The column under world position `x`, or -1 outside the field. */
export function columnAt(surface: Surface, x: number): number {
  const field = surface.field;
  if (!field) return -1;
  const column = columnIndex(surface, x);
  // What has been stopped at the right side of the page is over the last column, not past it.
  if (surface.kind === 'ground' && x === surface.x + surface.width) return field.columns - 1;
  return column >= 0 && column < field.columns ? column : -1;
}

/** The column under `x`, which may lie outside the field. */
export function columnIndex(surface: Surface, x: number): number {
  return Math.floor((x - surface.x - surface.field!.start) / CELL);
}

/** The column under `x`, or the one at the end that `x` lies past. */
export function nearestColumn(surface: Surface, x: number): number {
  return clamp(columnIndex(surface, x), 0, surface.field!.columns - 1);
}

/** The first column of a stretch that begins at `x`. With `lastColumn` before it, the stretch lies outside the field. */
export function firstColumn(surface: Surface, x: number): number {
  return Math.max(0, columnIndex(surface, x));
}

/** The last column of a stretch that ends at `x`. */
export function lastColumn(surface: Surface, x: number): number {
  return Math.min(surface.field!.columns - 1, columnIndex(surface, x));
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

/** World y of the snow top at `x`, or at the end nearest to it. */
export function nearestTop(surface: Surface, x: number): number {
  return columnTop(surface, nearestColumn(surface, x));
}

/** Whether the snow stands higher than world `y` in any column from `first` to `last`. */
export function standsAbove(surface: Surface, y: number, first: number, last: number): boolean {
  for (let column = first; column <= last; column++) if (columnTop(surface, column) < y) return true;
  return false;
}

/** `ownHeight` of every column. */
export function ownHeights(field: SnowField): Float64Array {
  const heights = new Float64Array(field.columns);
  for (let column = 0; column < field.columns; column++) heights[column] = ownHeight(field, column);
  return heights;
}

/** Call before a step, so that the snow can be drawn on its way from here to where the step leaves it. */
export function remember(field: SnowField): void {
  if (field.versionBefore === field.version) return;
  for (let column = 0; column < field.columns; column++) field.before[column] = height(field, column);
  field.versionBefore = field.version;
}

/** Keeps the parts of a column within it after snow has left its top. */
export function trim(field: SnowField, column: number): void {
  // An amount taken as an area comes back from the division a hair larger, and would leave less than nothing.
  if (field.depth[column]! < 0) field.depth[column] = 0;
  if (field.firm[column]! > field.depth[column]!) field.firm[column] = field.depth[column]!;
  if (field.packed[column]! > field.depth[column]!) field.packed[column] = field.depth[column]!;
  if (field.bonded[column]! > field.depth[column]!) field.bonded[column] = field.depth[column]!;
}

/** Px of height that every px of snow takes: less once it has been handled and lies dense. */
export function heightPerDepth(field: SnowField, dense: boolean): number {
  return dense ? 1 - field.give : 1;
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

/** All snow belonging to a field, including what the wind has lifted and not yet put down. */
export function totalArea(field: SnowField): number {
  return columnSum(field.depth) * CELL + field.flux;
}

/**
 * Sets off what hangs between the angles at which snow starts and stops: call where something touches the snow.
 * Takes the columns touched; their neighbours feel it too.
 */
export function shake(field: SnowField, first: number, last: number): void {
  const { flow } = field;
  for (let edge = Math.max(0, first - 2); edge <= Math.min(field.columns - 2, last + 1); edge++) {
    if (flow[edge] === 0) flow[edge] = SHAKEN;
  }
}

/** Takes all snow away, that in the wind included. */
export function emptyField(field: SnowField): void {
  field.depth.fill(0);
  field.firm.fill(0);
  field.packed.fill(0);
  field.bonded.fill(0);
  field.ceiling.fill(Infinity);
  field.flux = 0;
  markChanged(field);
}

/** Call after changing the shape: it must be painted again and may now be too steep. */
export function markChanged(field: SnowField): void {
  field.version++;
  field.awake = true;
  field.freezing = true;
}

/** The sum of one value of every column. */
export function columnSum(values: Float64Array): number {
  let sum = 0;
  for (let column = 0; column < values.length; column++) sum += values[column]!;
  return sum;
}

/**
 * Changes how far pressed snow gives way. What is pressed under a ball stays as low as it is: swelling, it would come
 * to lie over the ball. Returns the area that this takes away.
 */
export function giveWay(field: SnowField, give: number): number {
  const heights = give < field.give ? ownHeights(field) : null;
  field.give = give;
  let lost = 0;
  heights?.forEach((height, column) => {
    const swollen = ownHeight(field, column) - height;
    if (swollen <= 0 || field.ceiling[column] === Infinity) return;
    field.depth[column]! -= swollen;
    trim(field, column);
    lost += swollen * CELL;
  });
  return lost;
}
