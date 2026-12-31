/** The forces of a holding or a pushing pointer (architecture, sections 4.5 and 5). */
import { closestOnRounded, roundedTop } from '../geometry';
import { clamp } from '../math';
import { CELL } from '../model';
import type { Ball, Grip, Pusher, Scene, Settings } from '../model';
import { topAt } from '../snow/field';
import { rideHeight } from './ride';

const GRIP_STIFFNESS = 3600; // 1/s² for a tiny ball; with GRIP_RADIUS it gives the measured follow times
const GRIP_RADIUS = 8.6; // px; the radius at which weight has halved the stiffness
// No ball is heavier in the hand than the largest one measured: any slower, and a big ball trails far behind the pointer.
const HEAVIEST = 20; // px of radius
// Within SCRAPE_TOUCH px above a surface a held ball goes right down to it, and it starts to be drawn there from
// SCRAPE_REACH px. In between it moves no more than 1.4 px for each px of the hand, so it never snaps down.
const SCRAPE_TOUCH = 6;
const SCRAPE_REACH = 24;
const LIFT_RATE = 60; // 1/s at which a ball comes up onto the snow it is rolled over
const STEEPEST_CLIMB = 0.6; // px up per px along, about 30 degrees
const SPIN_FADE = 5; // 1/s at which a lifted ball stops spinning
const PUSH_SPEED = 600; // px/s, the fastest a shove can send a ball
// A slower pointer leans on a stack more softly. At its full push for the seconds that it takes to pass, the joints
// would bend ever further, and the stack would go over after all.
const LEANING_SPEED = 60; // px/s
// Stacked balls are only struck by a fast pointer that has passed right through them.
const SWIPE_SHARE = 0.1; // of the pointer's speed: enough to topple a snowman, too little to fire a ball away
const KNOCK = 55; // px/s that a ball on its own gets of a swipe: it rolls aside, but not out of reach
/** px/s from which a hand takes a ball along, or knocks it away if it is past it in one step. Slower, it may be reaching. */
export const SWIPE_PACE = 900;

/** Pulls the held ball towards the pointer: a critically damped spring, which cannot overshoot or tremble. */
export function applyGrip(grip: Grip, scene: Scene, settings: Settings, h: number): void {
  const { ball } = grip;
  const goal = reachableGoal(grip, scene, settings);
  const stiffness = ballStiffness(ball, settings);
  const damping = 2 * Math.sqrt(stiffness);
  const divisor = 1 + h * damping + h * h * stiffness; // implicit, so no setting can make it oscillate
  ball.vx = (ball.vx + h * stiffness * (goal.x - ball.x)) / divisor;
  ball.vy = (ball.vy + h * stiffness * (goal.y - ball.y)) / divisor;
  // The snow it rolls onto lifts it, sooner than the hand would, but no more steeply than a ball can climb.
  const lift = Math.min(LIFT_RATE * (ball.y - goal.y), STEEPEST_CLIMB * Math.abs(ball.vx));
  if (goal.lifted) ball.vy = Math.min(ball.vy, -lift);
  // Down on a surface or in its snow it rolls under the hand; in the air its spin dies away.
  ball.spin = goal.rolling ? ball.vx / ball.radius : ball.spin * (1 - SPIN_FADE * h);
}

/** How hard the hand pulls a ball that carries nothing, 1/s². */
function ballStiffness(ball: Ball, settings: Settings): number {
  return gripStiffness(Math.min(ball.radius, HEAVIEST), settings);
}

/** How long a ball trails behind a hand that moves on evenly, s. */
export function trailTime(ball: Ball, settings: Settings): number {
  return 2 / Math.sqrt(ballStiffness(ball, settings));
}

/** How hard the hand pulls, 1/s²: the less, the heavier the ball. */
export function gripStiffness(radius: number, settings: Settings): number {
  return (GRIP_STIFFNESS * settings.gripStrength) / (1 + (radius / GRIP_RADIUS) ** 2);
}

interface Goal {
  x: number;
  y: number;
  rolling: boolean;
  lifted: boolean; // it is the snow under the ball that keeps it as high as this
}

/**
 * The pointer minus the grab offset, moved out of anything solid first, so the hand never pulls into it. Snow never
 * holds it up: the ball goes where the hand is. Close above a surface it goes right down, which leaves a bare track.
 */
export function reachableGoal(grip: Grip, scene: Scene, settings: Settings): Goal {
  const { radius } = grip.ball;
  let x = grip.goalX;
  let y = grip.goalY;
  let rolling = false;
  let lifted = false;
  for (const surface of scene.surfaces) {
    if (!surface.active) continue;
    const { normalX, normalY, distance } = closestOnRounded(surface, surface.radius, x, y);
    if (distance < radius) {
      x += normalX * (radius - distance);
      y += normalY * (radius - distance);
    }
    if (surface.kind === 'ground') x = Math.min(Math.max(x, radius), scene.width - radius);
    if (!surface.field || x < surface.x || x > surface.x + surface.width) continue;
    const bare = surface.y + roundedTop(surface.width, surface.radius, x - surface.x);
    // Lifted until its underside is level with the hand at most: any further, and it would float up out of it.
    // On an element the hand is often lower than the ball can go, so there it counts as where the ball is held up.
    const hand = surface.kind === 'ground' ? grip.goalY : y;
    const face = Math.min(bare, Math.max(bare - rideHeight(grip.ball, surface, settings), hand));
    const beside = Math.min(topAt(surface, x - radius - CELL), topAt(surface, x + radius + CELL));
    if (y - radius < bare && y + radius > beside) rolling = true;
    const clearance = face - (y + radius);
    if (clearance < SCRAPE_REACH && (clearance > -0.5 || face < bare)) {
      const drawn = Math.max(0, clearance - SCRAPE_TOUCH) * (SCRAPE_REACH / (SCRAPE_REACH - SCRAPE_TOUCH));
      y = face - radius - drawn;
      rolling = true;
      lifted = face < bare;
    }
  }
  return { x: Math.min(Math.max(x, radius), scene.width - radius), y, rolling, lifted };
}

export interface Point {
  x: number;
  y: number;
}

/**
 * A moving pointer leans on the stacks it runs into. A ball on its own is rolled by the hand instead. `trail` holds where it was in the
 * steps before, oldest first, and `along` how much of its way since the last of them it has made by now. `mostOn`
 * tells how hard a ball of a stack may be pushed, px/s², with the pointer this share of the way into it. A stack only leans away from a push and falls to a swipe: a hand has to be able to come near a
 * snowman to pick it up.
 */
export function applyPusher(
  stacked: readonly Ball[],
  mostOn: (ball: Ball, into: number) => number,
  pusher: Pusher,
  trail: readonly Point[],
  along: number,
  h: number,
): void {
  const { vx, vy } = pusher;
  const speed = Math.hypot(vx, vy);
  if (speed === 0) return;
  const before = trail.at(-1) ?? pusher;
  const x = before.x + (pusher.x - before.x) * along;
  const y = before.y + (pusher.y - before.y) * along;
  const onBall = stacked.some((ball) => distanceTo(ball, pusher, pusher) <= ball.radius + pusher.radius);
  for (const ball of stacked) {
    if (ball.held) continue;
    const dx = ball.x - x;
    const dy = ball.y - y;
    const distance = Math.hypot(dx, dy);
    const into = 1 - distance / (ball.radius + pusher.radius);
    const touched = distance > 0 && into >= 0;
    const swiped = !onBall && isSwiped(ball, trail, pusher);
    if (!touched && !swiped) continue;
    const gentle = mostOn(ball, into) * Math.min(1, speed / LEANING_SPEED);
    if (touched) shove(ball, dx / distance, dy / distance, vx, vy, gentle * h);
    if (swiped) {
      shove(ball, vx / speed, vy / speed, vx * SWIPE_SHARE, vy * SWIPE_SHARE, PUSH_SPEED);
    }
  }
}

/**
 * Knocks away the balls on their own that a quick pointer has gone right through. One it comes up against it rolls
 * along, but from one step to the next it can be past a ball that it was never beside.
 */
export function strike(alone: readonly Ball[], pusher: Pusher, trail: readonly Point[]): void {
  const { vx } = pusher;
  if (Math.abs(vx) < SWIPE_PACE) return;
  for (const ball of alone) {
    if (!ball.held && isSwiped(ball, trail, pusher)) shove(ball, Math.sign(vx), 0, Math.sign(vx) * KNOCK, 0, KNOCK);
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
