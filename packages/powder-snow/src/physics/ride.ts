/** A held ball rolling over the snow on the ground that it does not take up (architecture, section 4.5). */
import { clamp } from '../math';
import type { Ball, Settings, Surface } from '../model';
import { markChanged, nearestColumn } from '../snow/field';
import { appetiteOf } from './ball';
import { SHOVED, STANDING } from './shape';

const RIDE_AHEAD = 0.5; // radii before its middle, and
const RIDE_WIDTH = 0.8; // radii each way: the snow that decides how high a held ball rolls
const NEGLIGIBLE = 0.01; // px of loose snow not worth pressing

/** Whether a held ball rolls over the snow it has no room for. On an element that goes over the end instead. */
export function ridesOn(ball: Ball, surface: Surface): boolean {
  return ball.held && surface.kind === 'ground';
}

/** The share of the snow in its way that a held ball rolls over instead of taking it up. */
export function leftUnder(ball: Ball, settings: Settings): number {
  return clamp(1 - SHOVED * settings.pickup * appetiteOf(ball, settings), 0, 1);
}

/**
 * How high above the bare surface a held ball rolls. What does not stick to it is pressed under it, and it has to
 * roll over that. The fuller it is, the more that is: only so does a big ball leave a track, and not bulldoze the page
 * bare with a dune before it.
 */
export function rideHeight(ball: Ball, surface: Surface, settings: Settings): number {
  const left = ridesOn(ball, surface) ? leftUnder(ball, settings) : 0;
  if (left === 0) return 0;
  const field = surface.field!;
  const direction = Math.abs(ball.vx) > STANDING ? Math.sign(ball.vx) : 0;
  const middle = ball.x + direction * RIDE_AHEAD * ball.radius;
  const first = nearestColumn(surface, middle - RIDE_WIDTH * ball.radius);
  const last = nearestColumn(surface, middle + RIDE_WIDTH * ball.radius);
  let depth = 0;
  for (let column = first; column <= last; column++) depth += field.depth[column]!;
  return (left * (1 - field.give) * depth) / (last - first + 1);
}

/** Packs loose snow of a column until its top has come down by `drop` px, or all of it is dense. */
export function pressDown(surface: Surface, column: number, drop: number): void {
  const field = surface.field!;
  const loose = field.depth[column]! - field.packed[column]!;
  if (loose <= NEGLIGIBLE || drop <= 0) return;
  field.packed[column]! += Math.min(loose, drop / field.give);
  markChanged(field);
}
