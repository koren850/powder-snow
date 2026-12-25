/** The angles at which lying snow starts to slide and comes to rest, for every part of the code that asks. */
import { smoothstep } from '../math';
import type { SnowField } from '../model';

// Friction coefficients, that is rise per px at `steepness` 1. Cold dry snow heaps at 30 to 45 degrees, and grains
// start to slide a few degrees above the angle at which they stop; how wide that gap is for snow was not found, so it
// is a choice.
const LOOSE_START = 0.97; // 44 degrees
const LOOSE_STOP = 0.81; // 39 degrees; a slide, with its speed behind it, ends a few degrees gentler
const FIRM_START = 2.5; // pressed snow is bonded and stands as walls, so ball tracks stay
const FIRM_STOP = 2.2; // once it breaks, broken pieces still pile steeply
const PRESSED_BELOW = 1; // px of loose snow under which a column counts as pressed
const GROWN = 0.95; // of the slope at which snow comes to rest: as steep as it can gather without sliding

// Snow grips a small rounded corner and hangs over it as a soft lip, but slips off a large one: px of radius.
const GRIPS = 24;
const SLIPS = 40;
export const LIP_SHARE = 0.62; // of the drop of a corner, that the lip is thicker there

/** Rise per px that loose snow can lie at for good: half way between the angles at which it starts and stops. */
export const REPOSE = (LOOSE_START + LOOSE_STOP) / 2;
const FIRM_REPOSE = (FIRM_START + FIRM_STOP) / 2;
/** Rise per px at which snow gathers at an edge. */
export const FLANK = GROWN * LOOSE_STOP;

/** Px of snow that hangs on to the rounded corner under this column, beyond what could stand on level ground. */
export function hangOf(field: SnowField, column: number, steepness: number): number {
  const radius = field.base[0]!;
  return LIP_SHARE * Math.min(1, steepness) * field.base[column]! * (1 - smoothstep(GRIPS, SLIPS, radius));
}

/** Whether what lies on top of this column has been pressed. */
export function isPressed(field: SnowField, column: number): boolean {
  return field.depth[column]! - field.firm[column]! < PRESSED_BELOW;
}

/** Rise per px, at `steepness` 1, above which this column's snow gives way by itself. */
export function startOf(field: SnowField, column: number): number {
  return isPressed(field, column) ? FIRM_START : LOOSE_START;
}

/** Rise per px, at `steepness` 1, at which this column's snow comes to rest once it slides. */
export function stopOf(field: SnowField, column: number): number {
  return isPressed(field, column) ? FIRM_STOP : LOOSE_STOP;
}

/** Rise per px, at `steepness` 1, that this column's snow can lie at. */
export function reposeOf(field: SnowField, column: number): number {
  return isPressed(field, column) ? FIRM_REPOSE : REPOSE;
}
