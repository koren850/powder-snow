/** The forces of a holding or a pushing pointer (architecture, sections 4.5 and 5). */
import { closestOnRounded, roundedTop } from '../geometry';
import { clamp } from '../math';
import { CELL, GRAVITY } from '../model';
import type { Ball, Grip, Pusher, Scene, Settings, Surface } from '../model';
import { columnAt, columnTop } from '../snow/field';

const GRIP_STIFFNESS = 3600; // 1/s² for a tiny ball; with GRIP_RADIUS it gives the measured follow times
const GRIP_RADIUS = 8.6; // px; the radius at which weight has halved the stiffness
const SCRAPE_REACH = 6; // px above a surface within which a held ball scrapes down to it
const SHALLOW = 32; // px of snow a held ball can always be pulled right through, leaving the surface bare
const RIDING_SINK = 0.6; // of its radius a held ball sinks into snow too deep for that
const BESIDE = 9; // px beyond the ball's outline where the snow it has not yet touched is looked at
const SPIN_FADE = 5; // 1/s at which a lifted ball stops spinning
const STACK_GRIP = 0.25; // of the usual stiffness when other balls are frozen to the held one: a stack is carried with care
const PUSH_SPEED = 600; // px/s, the fastest a shove can send a ball
const PUSH_STRENGTH = 3 * GRAVITY; // px/s²
// A fast pointer touches a ball too briefly for the push to build up, so a swipe strikes it instead.
const SWIPE_SHARE = 0.1; // of the pointer's speed: enough to topple a snowman, too little to fire a ball away

/** Pulls the held ball towards the pointer: a critically damped spring, which cannot overshoot or tremble. */
export function applyGrip(grip: Grip, joined: boolean, scene: Scene, settings: Settings, h: number): void {
  const { ball } = grip;
  const goal = reachableGoal(grip, scene);
  const share = settings.gripStrength * (joined ? STACK_GRIP : 1);
  const stiffness = (GRIP_STIFFNESS * share) / (1 + (ball.radius / GRIP_RADIUS) ** 2);
  const damping = 2 * Math.sqrt(stiffness);
  const divisor = 1 + h * damping + h * h * stiffness; // implicit, so no setting can make it oscillate
  ball.vx = (ball.vx + h * stiffness * (goal.x - ball.x)) / divisor;
  ball.vy = (ball.vy + h * stiffness * (goal.y - ball.y)) / divisor;
  // Down on a surface it rolls under the hand; in the air its spin dies away. With others frozen to it, it is only
  // slid: rolling it would turn the whole stack over like a wheel.
  if (joined) ball.spin = 0;
  else ball.spin = goal.scraping ? ball.vx / ball.radius : ball.spin * (1 - SPIN_FADE * h);
}

/**
 * The pointer minus the grab offset, moved out of anything solid first, so the hand never pulls into it. Close above
 * a surface it goes right down, which leaves a bare track behind the ball.
 */
function reachableGoal(grip: Grip, scene: Scene): { x: number; y: number; scraping: boolean } {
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
    const afloat = ridingHeight(surface, grip.ball);
    if (y > afloat && y - radius < face) {
      y = afloat;
      scraping = true;
    }
    const clearance = face - (y + radius);
    if (clearance > -0.5 && clearance < SCRAPE_REACH) {
      y = face - radius;
      scraping = true;
    }
  }
  return { x: Math.min(Math.max(x, radius), scene.width - radius), y, scraping };
}

/**
 * The lowest a held ball goes in this surface's snow. In deep snow it rides on top, where it can be seen; going by
 * the snow just beside it, which it has not cut yet, it climbs hills and follows them down.
 */
function ridingHeight(surface: Surface, ball: Ball): number {
  const { radius } = ball;
  let top = Infinity;
  let depth = 0;
  for (let across = radius; across <= radius + BESIDE; across += CELL) {
    for (let side = -1; side <= 1; side += 2) {
      const column = columnAt(surface, ball.x + side * across);
      if (column < 0) continue;
      const here = columnTop(surface, column);
      if (here >= top) continue;
      top = here;
      depth = surface.field!.depth[column]!;
    }
  }
  const sink = Math.max(RIDING_SINK * radius, Math.min(depth, 2 * SHALLOW - depth));
  return top + sink - radius;
}

export interface Point {
  x: number;
  y: number;
}

/**
 * A moving pointer shoves the balls it runs into, and never pulls or bounces them. `trail` holds where it was in the
 * steps before, oldest first. Balls frozen into a stack only give way to a swipe: a hand has to be able to come near a
 * snowman to pick it up.
 */
export function applyPusher(
  balls: readonly Ball[],
  isJoined: (ball: Ball) => boolean,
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
    if (distance > 0 && distance <= ball.radius + pusher.radius && !isJoined(ball)) {
      shove(ball, dx / distance, dy / distance, vx, vy, PUSH_STRENGTH * h);
    }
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
