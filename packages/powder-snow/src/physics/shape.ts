/** The outline of a ball and how it meets things: facts that several parts of the physics must agree on. */
import type { Ball } from '../model';

export const SUPPORTING_NORMAL = -0.5; // a contact normal pointing at least this far up carries weight
export const NESTLE = 0.45; // of its radius a ball sinks into the one it freezes to, so a snowman reads as one body
export const TOUCHING = 0.6; // px of gap still counted as touching: the 0.25 px allowed overlap and some slack

const TOP_HEAVY = 1.25; // times the radius of the ball below: twice its weight

export const LANDING_SPEED = 100; // px/s down above which a ball knocks a hollow into loose snow
export const FLATTEN_RATE = 0.35; // share of the radius per second, so a ball is fully settled within half a second

export const STANDING = 5; // px/s under which a ball stands, and pushes its heap to both sides
export const ROLLING = 45; // px/s from which a ball counts as rolling, and not as rocking in place
// Of the pick-up, what a ball that is shoved through snow keeps, as snow slides back into its way: fitted to the
// measured ball from 200 px through 14 px of snow, and to the heap it leaves.
export const SHOVED = 0.9;

const SINK_BASE = 1; // px that even the smallest ball presses into loose snow
const SINK_PER_RADIUS = 0.04; // bigger balls are heavier, so they press a little deeper

/** Whether a hand drags this ball: it then takes along all the snow in its way, so none passes over it. */
export function isDragged(ball: Ball): boolean {
  return ball.held && Math.hypot(ball.vx, ball.vy) > STANDING;
}

/** Whether a ball is too big to stand on one this small: snow so narrow would give way under it. */
export function isTopHeavy(upper: Ball, lower: Ball): boolean {
  return upper.radius > TOP_HEAVY * lower.radius;
}

/** Sorts balls lowest first; of two at one height, the older first. */
export function byHeight(one: Ball, other: Ball): number {
  return other.y - one.y || one.id - other.id;
}

/** How far a ball presses into loose snow before the snow holds it. */
export function sinkOf(radius: number): number {
  return SINK_BASE + SINK_PER_RADIUS * radius;
}

/** Distance from the centre to the underside, which is flattened on a ball that has settled. */
export function soleOf(ball: Ball): number {
  return ball.radius * (1 - ball.flat);
}

/** World y of the underside of the ball, `across` px from its middle; past its sides that of the middle. */
export function outlineY(ball: Ball, across: number): number {
  return ball.y + Math.min(Math.sqrt(Math.max(0, ball.radius ** 2 - across ** 2)), soleOf(ball));
}
