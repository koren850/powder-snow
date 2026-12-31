/** A held ball rolling over the snow that it does not take up (architecture, section 4.5). */
import { clamp } from '../math';
import type { Ball, Settings, Surface } from '../model';
import { markChanged, nearestColumn } from '../snow/field';
import { appetiteOf } from './ball';
import { SHOVED, STANDING } from './shape';

const RIDE_AHEAD = 0.5; // radii before its middle, and
const RIDE_WIDTH = 0.8; // radii each way: the snow that decides how high a held ball rolls
// Px of snow beside a ball that it still clears off an element, as measured, and from which it rolls over what it has no
// use for, as on the ground. The bank it pushes counts, so that never grows into a wall: it is rolled over first.
const CLEARED = 24;
const ROLLED_OVER = 40;
const BESIDE = 2; // radii from its middle, from its side on: the snow that counts for this
const NEGLIGIBLE = 0.01; // px of loose snow not worth pressing

/** The share of the snow in its way that sticks to a held ball. */
export function stickingShare(ball: Ball, settings: Settings): number {
  return clamp(SHOVED * settings.pickup * appetiteOf(ball, settings), 0, 1);
}

/** The share of the snow in its way that a held ball rolls over. What is left of it sticks, or is pushed ahead. */
export function leftUnder(ball: Ball, surface: Surface, settings: Settings): number {
  if (!ball.held) return 0;
  const rolls = surface.kind === 'ground' ? 1 : (snowBeside(ball, surface) - CLEARED) / (ROLLED_OVER - CLEARED);
  return clamp(rolls, 0, 1) * (1 - stickingShare(ball, settings));
}

/** How deep the snow lies beside a ball, on its deeper side: turning round or stopping changes nothing. */
function snowBeside({ x, radius }: Ball, surface: Surface): number {
  const left = meanDepth(surface, x - BESIDE * radius, x - radius);
  return Math.max(left, meanDepth(surface, x + radius, x + BESIDE * radius));
}

function meanDepth(surface: Surface, from: number, to: number): number {
  const { depth } = surface.field!;
  const first = nearestColumn(surface, from);
  const last = nearestColumn(surface, to);
  let sum = 0;
  for (let column = first; column <= last; column++) sum += depth[column]!;
  return sum / (last - first + 1);
}

/**
 * How high above the bare surface a held ball rolls. What does not stick to it is pressed under it, and it has to
 * roll over that. The fuller it is, the more that is: only so does a big ball leave a track, and not bulldoze the page
 * bare with a dune before it.
 */
export function rideHeight(ball: Ball, surface: Surface, settings: Settings): number {
  const left = leftUnder(ball, surface, settings);
  if (left === 0) return 0;
  const direction = Math.abs(ball.vx) > STANDING ? Math.sign(ball.vx) : 0;
  const middle = ball.x + direction * RIDE_AHEAD * ball.radius;
  const reach = RIDE_WIDTH * ball.radius;
  return left * (1 - surface.field!.give) * meanDepth(surface, middle - reach, middle + reach);
}

/** Packs loose snow of a column until its top has come down by `drop` px, or all of it is dense. */
export function pressDown(surface: Surface, column: number, drop: number): void {
  const field = surface.field!;
  const loose = field.depth[column]! - field.packed[column]!;
  if (loose <= NEGLIGIBLE || drop <= 0) return;
  field.packed[column]! += Math.min(loose, drop / field.give);
  markChanged(field);
}
