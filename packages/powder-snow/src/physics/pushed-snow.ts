/** Where the snow goes that a ball pushes aside: a heap or a bank before it, or over an end (architecture, section 4.4). */
import { heightOf } from '../geometry';
import { CELL, type Ball, type Grip, type Settings, type Spill, type Surface } from '../model';
import { addSnow, restingX } from '../snow/add-and-take';
import { nearestColumn, nearestTop, ownHeights, topAt } from '../snow/field';
import { bankArea, pourBank, spillOverEnd } from '../snow/heap';
import { STANDING } from './shape';

// The bank of a held ball stands BANK_LIP + BANK_GROWTH * sqrt(its area) above the snow it is pushed into, at most.
const BANK_LIP = 4;
const BANK_GROWTH = 0.24;
const BANK_ON_BALL = 0.25; // of a held ball's radius, which its bank stands higher than the pointer's
const AGAINST_BALL = 1; // rise per px of that bank under the ball's front, about the slope at which loose snow lies
const BANK_CROWN = 2; // less than for the pointer's: it is steeper for its length, as so broad a face holds it up
const BANK_FROM = 0.7; // of a held ball's radius ahead of its middle, where its bank begins, under its front
// A ball drives a bank no taller than this, measured from its underside. Any more passes over it and stays behind.
const TALLEST_BANK = 90; // px, about three times the radius of a full-grown ball
const HEAP_AHEAD = 2; // radii, the half width of the heap before a ball: broad, as it slides on ahead of it
const HEAP_SPREAD = 6; // px, the least half width of the heap pushed ahead

/** Snow that a ball has taken and does not keep. */
export interface Pushed {
  ball: Ball;
  surface: Surface;
  area: number;
  ahead: boolean; // the ball drives it before itself, and does not leave it behind
}

/** Lays it down, or lets it fall over the end of the surface. */
export function layAside(
  { ball, surface, area, ahead }: Pushed,
  grip: Grip | null,
  settings: Settings,
  spill: Spill,
): void {
  const shoves = ahead && grip?.ball === ball && surface.kind !== 'ground' && Math.abs(ball.vx) > STANDING;
  if (shoves) shoveAhead(grip, surface, area, settings, spill);
  else heapBeside(ball, surface, area, ahead, settings.steepness, spill);
}

/** Whether the bank before the ball can still grow. */
export function canCarry(ball: Ball, surface: Surface): boolean {
  const front = ball.x + Math.sign(ball.vx) * (ball.radius + CELL);
  return nearestTop(surface, front) > ball.y + ball.radius - TALLEST_BANK;
}

/** How high the snow of a surface stood as the hand first found it, during this hold. */
function metDepths(surface: Surface, grip: Grip): Float64Array {
  grip.met ??= new Map();
  let depths = grip.met.get(surface.id);
  if (depths?.length !== surface.field!.columns) {
    depths = ownHeights(surface.field!);
    grip.met.set(surface.id, depths);
  }
  return depths;
}

/**
 * How far above the snow it is pushed into the bank before a held ball stands at most, px: the more it holds, the
 * higher, but only as its square root, and most of the new snow goes into its length.
 */
function bankHeight(
  surface: Surface,
  before: Float64Array,
  front: number,
  direction: -1 | 1,
  area: number,
  steepness: number,
): number {
  const load = area + bankArea(surface, before, front, direction);
  return (BANK_LIP + BANK_GROWTH * Math.sqrt(load)) * Math.sqrt(steepness);
}

/** A ball held on an element drives a bank before it, of the same shape as the one the pointer pushes. */
function shoveAhead(grip: Grip, surface: Surface, area: number, settings: Settings, spill: Spill): void {
  const { ball } = grip;
  const direction = ball.vx > 0 ? 1 : -1;
  const before = metDepths(surface, grip);
  const from = ball.x + direction * BANK_FROM * ball.radius;
  // A ball is a broader face than the pointer, and its bank stands that much higher up it.
  const height = bankHeight(surface, before, from, direction, area, settings.steepness) + BANK_ON_BALL * ball.radius;
  const left = pourBank(surface, {
    from,
    direction,
    area,
    floor: heightOf(surface.field!, nearestColumn(surface, ball.x)),
    before,
    height,
    dense: false, // it crumbles off the ball as it lay
    crown: BANK_CROWN,
    lean: AGAINST_BALL,
    steepness: settings.steepness,
  });
  if (left > 0) spillOverEnd(surface, direction, left, spill, ball.vx);
}

/**
 * What the ball did not keep lands as a loose heap, or falls over the edge: ahead of a ball that ploughs, behind one
 * that rolls, out of its way, and to both sides of one that stands or is held still.
 */
function heapBeside(ball: Ball, surface: Surface, area: number, ahead: boolean, steepness: number, spill: Spill): void {
  const direction = Math.abs(ball.vx) > STANDING ? Math.sign(ball.vx) : 0;
  const sides = direction === 0 ? ([-1, 1] as const) : [(ahead ? direction : -direction) as -1 | 1];
  for (const side of sides) {
    const share = area / sides.length;
    // As broad as the ball that pushes it, or a heap pushed slowly stands up as a nub.
    const spread = Math.max(HEAP_SPREAD, ahead || ball.held ? HEAP_AHEAD * ball.radius : 0, Math.sqrt(2 * share));
    const x = restingX(surface, ball.x + side * (ball.radius + spread), steepness);
    const refused = addSnow(surface, x, share, spread);
    if (refused <= 0) continue;
    const top = topAt(surface, x);
    // Past the end there is only air: it falls from the end itself, and not from where the heap would have been.
    if (top === Infinity) spillOverEnd(surface, side, refused, spill, ball.vx);
    else spill(x, top - 1, refused, ball.vx);
  }
}
