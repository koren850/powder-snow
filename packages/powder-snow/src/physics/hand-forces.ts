/** The forces of a holding or a pushing pointer (architecture, sections 4.5 and 5). */
import { closestOnRounded, heightOf, roundedTop } from '../geometry';
import { clamp } from '../math';
import { CELL, GRAVITY } from '../model';
import type { Ball, Grip, Pusher, Scene, Settings, Surface } from '../model';
import { columnAt, columnTop, columnX, heightsOf } from '../snow/field';
import { soleOf } from './shape';

const GRIP_STIFFNESS = 3600; // 1/s² for a tiny ball; with GRIP_RADIUS it gives the measured follow times
const GRIP_RADIUS = 8.6; // px; the radius at which weight has halved the stiffness
// Within SCRAPE_TOUCH px above a surface a held ball goes right down to it, and it starts to be drawn there from
// SCRAPE_REACH px. In between it moves no more than 1.4 px for each px of the hand, so it never snaps down.
const SCRAPE_TOUCH = 6;
const SCRAPE_REACH = 24;
const SHALLOW = 32; // px of snow a held ball can always be pulled right through, leaving the surface bare
const RIDING_SINK = 0.6; // of its radius a held ball sinks into snow too deep for that
const BESIDE = 9; // px beyond the ball's outline where the snow it has not yet touched is looked at
const SETTLING_SPEED = 60; // px/s under which a held ball starts to settle onto what is under it
const SPIN_FADE = 5; // 1/s at which a lifted ball stops spinning
const PUSH_SPEED = 600; // px/s, the fastest a shove can send a ball
export const PUSH_STRENGTH = 3 * GRAVITY; // px/s²
// A fast pointer touches a ball too briefly for the push to build up, so a swipe strikes it instead.
const SWIPE_SHARE = 0.1; // of the pointer's speed: enough to topple a snowman, too little to fire a ball away

/** Pulls the held ball towards the pointer: a critically damped spring, which cannot overshoot or tremble. */
export function applyGrip(grip: Grip, scene: Scene, settings: Settings, h: number): void {
  const { ball } = grip;
  const goal = reachableGoal(grip, scene);
  const stiffness = gripStiffness(ball.radius, settings);
  const damping = 2 * Math.sqrt(stiffness);
  const divisor = 1 + h * damping + h * h * stiffness; // implicit, so no setting can make it oscillate
  ball.vx = (ball.vx + h * stiffness * (goal.x - ball.x)) / divisor;
  ball.vy = (ball.vy + h * stiffness * (goal.y - ball.y)) / divisor;
  // Down on a surface it rolls under the hand; in the air its spin dies away.
  ball.spin = goal.scraping ? ball.vx / ball.radius : ball.spin * (1 - SPIN_FADE * h);
}

/** How hard the hand pulls, 1/s²: the less, the heavier the ball. */
export function gripStiffness(radius: number, settings: Settings): number {
  return (GRIP_STIFFNESS * settings.gripStrength) / (1 + (radius / GRIP_RADIUS) ** 2);
}

/**
 * The pointer minus the grab offset, moved out of anything solid first, so the hand never pulls into it. Close above
 * a surface it goes right down, which leaves a bare track behind the ball.
 */
export function reachableGoal(grip: Grip, scene: Scene): { x: number; y: number; scraping: boolean } {
  const { radius } = grip.ball;
  let x = grip.goalX;
  let y = grip.goalY;
  let scraping = false;
  for (const surface of scene.surfaces) {
    if (!surface.active) continue;
    const { normalX, normalY, distance } = closestOnRounded(surface, surface.radius, x, y);
    if (distance < radius) {
      x += normalX * (radius - distance);
      y += normalY * (radius - distance);
    }
    if (!surface.field || x < surface.x || x > surface.x + surface.width) continue;
    const face = surface.y + roundedTop(surface.width, surface.radius, x - surface.x);
    const floor = lowest(surface, grip);
    if (y > floor && y - radius < face) {
      y = floor;
      scraping = true;
    }
    const clearance = face - (y + radius);
    if (clearance > -0.5 && clearance < SCRAPE_REACH) {
      const drawn = Math.max(0, clearance - SCRAPE_TOUCH) * (SCRAPE_REACH / (SCRAPE_REACH - SCRAPE_TOUCH));
      y = face - radius - drawn;
      scraping = true;
    }
  }
  return { x: Math.min(Math.max(x, radius), scene.width - radius), y, scraping };
}

/**
 * As low as it rides in the snow the hand met. A ball held still goes further if there is air under it, as there is
 * once it has soaked up the snow it stood on; one on the move does not, or it would sink into the cut of its own
 * front and never climb anything.
 */
function lowest(surface: Surface, grip: Grip): number {
  const riding = ridingHeight(surface, grip);
  const still = 1 - clamp(Math.abs(grip.ball.vx) / SETTLING_SPEED, 0, 1);
  return riding + still * Math.max(0, restingHeight(surface, grip.ball) - riding);
}

/**
 * The lowest a held ball goes in this surface's snow. In deep snow it rides on top, where it can be seen; going by
 * the snow just beside it, which it has not cut yet, it climbs hills and follows them down. On an element that is the
 * snow as the hand first found it: the heap the ball pushes is not a hill, and it is pulled through to a bare track
 * as measured. The ground is wide and deep, and there a ball climbs whatever has piled up in front of it.
 */
function ridingHeight(surface: Surface, grip: Grip): number {
  const { ball } = grip;
  const { radius } = ball;
  const field = surface.field!;
  const met = surface.kind === 'ground' ? null : metDepths(surface, grip);
  const base = field.base;
  let top = Infinity;
  let depth = 0;
  for (let across = radius; across <= radius + BESIDE; across += CELL) {
    for (let side = -1; side <= 1; side += 2) {
      const column = columnAt(surface, ball.x + side * across);
      if (column < 0) continue;
      const height = met ? met[column]! : heightOf(field, column);
      const here = surface.y + base[column]! - height;
      if (here >= top) continue;
      top = here;
      depth = height;
    }
  }
  const sink = Math.max(RIDING_SINK * radius, Math.min(depth, 2 * SHALLOW - depth));
  return top + sink - radius;
}

/** How high the snow of a surface stood as the hand first found it, during this hold. */
export function metDepths(surface: Surface, grip: Grip): Float64Array {
  grip.met ??= new Map();
  let depths = grip.met.get(surface.id);
  if (depths?.length !== surface.field!.columns) {
    depths = heightsOf(surface.field!);
    grip.met.set(surface.id, depths);
  }
  return depths;
}

/** Where the ball would touch the snow that is under it now. */
export function restingHeight(surface: Surface, ball: Ball): number {
  const { radius } = ball;
  const sole = soleOf(ball);
  let height = Infinity;
  for (let x = ball.x - radius; x <= ball.x + radius; x += CELL) {
    const column = columnAt(surface, x);
    if (column < 0) continue;
    const across = columnX(surface, column) - ball.x;
    if (Math.abs(across) >= radius) continue;
    const below = Math.min(Math.sqrt(radius * radius - across * across), sole);
    height = Math.min(height, columnTop(surface, column) - below);
  }
  return height === Infinity ? -Infinity : height;
}

export interface Point {
  x: number;
  y: number;
}

/**
 * A moving pointer shoves the balls it runs into, and never pulls or bounces them. `trail` holds where it was in the
 * steps before, oldest first. `mostPush` tells how hard a ball may be pushed, px/s², with the pointer this share of
 * the way into it. A stack only leans away from a push and falls to a swipe: a hand has to be able to come near a
 * snowman to pick it up.
 */
export function applyPusher(
  balls: readonly Ball[],
  mostPush: (ball: Ball, into: number) => number,
  pusher: Pusher,
  trail: readonly Point[],
  h: number,
): void {
  const { vx, vy } = pusher;
  const speed = Math.hypot(vx, vy);
  if (speed === 0) return;
  const onBall = balls.some((ball) => distanceTo(ball, pusher, pusher) <= ball.radius + pusher.radius);
  for (const ball of balls) {
    if (ball.held) continue;
    const dx = ball.x - pusher.x;
    const dy = ball.y - pusher.y;
    const distance = Math.hypot(dx, dy);
    const into = 1 - distance / (ball.radius + pusher.radius);
    if (distance > 0 && into >= 0) shove(ball, dx / distance, dy / distance, vx, vy, mostPush(ball, into) * h);
    if (!onBall && isSwiped(ball, trail, pusher)) {
      shove(ball, vx / speed, vy / speed, vx * SWIPE_SHARE, vy * SWIPE_SHARE, PUSH_SPEED);
    }
  }
}

/** Speeds the ball up along a direction towards what the pointer asks, by at most `most` px/s. */
function shove(ball: Ball, x: number, y: number, vx: number, vy: number, most: number): void {
  // A resting ball is only pushed sideways: pressing down on it must not launch it.
  const resting = ball.support >= 0;
  const normalX = resting ? Math.sign(x) : x;
  const normalY = resting ? 0 : y;
  const wanted = Math.min(vx * normalX + vy * normalY, PUSH_SPEED);
  const missing = wanted - (ball.vx * normalX + ball.vy * normalY);
  if (wanted <= 0 || missing <= 0) return;

  const change = Math.min(missing, most);
  ball.vx += normalX * change;
  ball.vy += normalY * change;
  ball.calmFor = 0; // tells a sleeping ball's owner to wake it
}

/**
 * Whether the pointer has just come out of the far side of a ball it entered a moment ago. One that is still on
 * a ball, or was resting on this one, is a hand reaching for a snowman or leaving it, and must not knock it apart.
 */
function isSwiped(ball: Ball, trail: readonly Point[], pusher: Pusher): boolean {
  const reach = ball.radius + pusher.radius;
  const before = trail.at(-1);
  if (!before || distanceTo(ball, trail[0]!, trail[0]!) <= reach) return false;
  return distanceTo(ball, before, pusher) <= reach;
}

/** How near a straight move from one point to another comes to the middle of the ball. */
function distanceTo(ball: Ball, from: Point, to: Point): number {
  const stepX = to.x - from.x;
  const stepY = to.y - from.y;
  const length = stepX * stepX + stepY * stepY;
  const along = length > 0 ? clamp(((ball.x - from.x) * stepX + (ball.y - from.y) * stepY) / length, 0, 1) : 0;
  return Math.hypot(ball.x - from.x - along * stepX, ball.y - from.y - along * stepY);
}
