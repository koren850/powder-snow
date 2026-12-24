/**
 * Set snow holds faces that loose grains could not (architecture, section 4.10). A vertical face of a soil with
 * cohesion c stands up to Hc = 4c / (ρg) · tan(45° + φ/2) (Rankine). For snow that has begun to freeze together,
 * c = 40 Pa, ρ = 125 kg/m³ and φ = 35° give about 0.25 m, 38 px at 150 px to the metre.
 */
import { heightOf } from '../geometry';
import { clamp } from '../math';
import { CELL, type SnowField } from '../model';

export const HOLD_HEIGHT = 40; // px of vertical face that set snow holds at `cling` 1
const FRESH = 6; // px of snow not yet set on top of a column, from which on it behaves as loose grains
const PRESSED_BELOW = 1; // px of loose snow under which a column is pressed, and so set
// s; ice grains freeze together in under a second (Szabo & Schneebeli 2007) and go on gaining strength
const SET_TIME = 1;
const UNSEEN = 0.5; // px of loose snow that no longer matters to a face

/** The height, px, of vertical face that this column's snow holds. */
export function holdOf(field: SnowField, column: number): number {
  if (field.hold <= 0) return 0;
  if (field.depth[column]! - field.firm[column]! < PRESSED_BELOW) return field.hold;
  return field.hold * clamp(1 - (field.depth[column]! - field.bonded[column]!) / FRESH, 0, 1);
}

/**
 * Whether cohesion keeps up the step down from column `high` to its neighbour `low`. A face no taller than the snow
 * holds stands at any angle; a taller one only the steeper than `friction` (rise per px) the more of it is held.
 */
export function holds(field: SnowField, high: number, low: number, friction: number, weakening = 1): boolean {
  const hold = holdOf(field, high) * weakening;
  if (hold <= 0) return false;
  const face = faceHeight(field, high, low, friction);
  const slope = (heightOf(field, high) - heightOf(field, low)) / CELL;
  return face <= hold || slope * (1 - hold / face) <= friction;
}

/** The drop of the whole face that the step from `high` to `low` is part of: every step steeper than `friction`. */
export function faceHeight(field: SnowField, high: number, low: number, friction: number): number {
  const downhill = low - high;
  const step = friction * CELL;
  const top = faceTop(field, high, low, friction);
  let foot = low;
  while (isInside(field, foot + downhill) && heightOf(field, foot) - heightOf(field, foot + downhill) > step)
    foot += downhill;
  return heightOf(field, top) - heightOf(field, foot);
}

/** The column at the top of that face. */
export function faceTop(field: SnowField, high: number, low: number, friction: number): number {
  const uphill = high - low;
  let top = high;
  while (isInside(field, top + uphill) && heightOf(field, top + uphill) - heightOf(field, top) > friction * CELL)
    top += uphill;
  return top;
}

/** Snow that has lain still a while freezes together. */
export function harden(field: SnowField, dt: number): void {
  if (field.hold <= 0) return;
  const share = Math.min(1, dt / SET_TIME);
  let freezing = false;
  for (let column = 0; column < field.columns; column++) {
    const loose = field.depth[column]! - field.bonded[column]!;
    field.bonded[column]! += loose * share;
    freezing ||= loose * (1 - share) > UNSEEN;
  }
  field.freezing = freezing;
}

function isInside(field: SnowField, column: number): boolean {
  return column >= 0 && column < field.columns;
}
