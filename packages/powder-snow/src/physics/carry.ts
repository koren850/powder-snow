/**
 * A hand that carries a stack by one of its balls (architecture, section 4.5). It goes where the pointer goes,
 * whatever hangs from it, only slower the heavier the whole is; the joints pull the rest along. What hangs below the
 * held ball swings from the wrist and comes to hang straight; what stands on it is held level.
 */
import { closestOnRounded } from '../geometry';
import {
  CELL,
  GRAVITY,
  type Ball,
  type Bond,
  type Grip,
  type Rect,
  type Scene,
  type Settings,
  type Surface,
} from '../model';
import { supportAt } from '../snow/around-balls';
import { columnAt, columnX } from '../snow/field';
import { gripStiffness, reachableGoal } from './hand-forces';
import type { SettledBall } from './ball';
import { soleOf, SUPPORTING_NORMAL } from './shape';
import { joinedWith, weigh, type Weight } from './stack';

const LEVEL = Math.cos((60 * Math.PI) / 180); // weight within this of straight above the held ball stands on it
// How many times firmer the wrist holds a hanging stack straight than its own weight does. With none it would swing
// like a bell at every move, as this world's hand is quick for its gravity.
const WRIST = 2;
const WRIST_DAMPING = 0.6; // share of critical: it swings past once, a little, and hangs still
const LEAST_GRAVITY = 0.1; // for the wrist, which holds a stack straight without any weight too
const CARE = 0.5; // of the usual pull: a stack is carried with care

/** The stack in the hand, worked out when it is taken and again when it loses a part. */
export interface Load {
  balls: Ball[]; // the held one included
  wrist: { softness: number; bias: number; impulse: number };
}

/** What the hand has hold of besides the ball itself, or null for a ball on its own. */
export function loadOf(grip: Grip, bonds: readonly Bond[]): Load | null {
  const { ball } = grip;
  const balls = [...joinedWith([ball], bonds)];
  if (balls.length === 1) return null;
  const { x, y } = weigh(balls);
  (ball as SettledBall).swings = ball.y - y < LEVEL * Math.hypot(x - ball.x, y - ball.y);
  return { balls, wrist: { softness: 0, bias: 0, impulse: 0 } };
}

/** Moves the held ball towards the pointer: a critically damped pull that has the weight of the whole to move. */
export function carryStack(grip: Grip, load: Load, scene: Scene, settings: Settings, h: number): void {
  const { ball } = grip;
  const weight = weigh(load.balls);
  const goal = clearOfThings(reachableGoal(grip, scene, settings), load, ball, scene);
  const stiffness = CARE * gripStiffness(Math.cbrt(weight.mass), settings);
  const divisor = 1 + 2 * h * Math.sqrt(stiffness) + h * h * stiffness;
  ball.vx = (ball.vx + h * stiffness * (goal.x - ball.x)) / divisor;
  ball.vy = (ball.vy + h * stiffness * (goal.y - ball.y)) / divisor;
  if ((ball as SettledBall).swings) prepareWrist(ball, load, weight, settings, h);
  else ball.spin = 0;
}

/** Moves the goal so that no other ball of the stack is pressed into an element, or deeper into snow than it lies. */
function clearOfThings(goal: { x: number; y: number }, load: Load, held: Ball, scene: Scene): { x: number; y: number } {
  let { x, y } = goal;
  for (const ball of load.balls) {
    if (ball === held) continue;
    const besideX = ball.x - held.x;
    const besideY = ball.y - held.y;
    for (const surface of scene.surfaces) {
      if (!surface.active) continue;
      const stop = stopAt(surface, ball, x + besideX, y + besideY);
      x = stop.x - besideX;
      y = stop.y - besideY;
      const near = closestOnRounded(surface, surface.radius, x + besideX, y + besideY);
      const reach = near.normalY < SUPPORTING_NORMAL ? soleOf(ball) : ball.radius;
      const inside = Math.max(0, reach - near.distance);
      x += near.normalX * inside;
      y += near.normalY * inside;
      if (!surface.field || ball.y > surface.y) continue;
      const lying = restingHeight(surface, ball);
      if (lying > -Infinity) y = Math.min(y, lying - besideY);
    }
    x = Math.min(Math.max(x, ball.radius - besideX), scene.width - ball.radius - besideX);
  }
  return { x, y };
}

/**
 * Where a ball on its way to (x, y) comes to a stop: at the side of the element that it would have to pass through. From
 * deep inside, the nearest way out can be the far side, and the hand would crush the stack against this one.
 */
function stopAt({ x: left, y: top, width, height }: Rect, ball: Ball, x: number, y: number): { x: number; y: number } {
  const { radius } = ball;
  if (y < ball.y && crosses(top + height, ball.y, y, ball.x, x, left, width)) return { x, y: top + height + radius };
  if (y > ball.y && crosses(top, ball.y, y, ball.x, x, left, width)) return { x, y: top - radius };
  if (x < ball.x && crosses(left + width, ball.x, x, ball.y, y, top, height)) return { x: left + width + radius, y };
  if (x > ball.x && crosses(left, ball.x, x, ball.y, y, top, height)) return { x: left - radius, y };
  return { x, y };
}

/** Whether a way crosses a side: a line at `line` on one axis, from `start` on and `length` px long on the other. */
function crosses(
  line: number,
  from: number,
  to: number,
  asideFrom: number,
  asideTo: number,
  start: number,
  length: number,
): boolean {
  const share = (line - from) / (to - from);
  const along = asideFrom + (asideTo - asideFrom) * share - start;
  return share >= 0 && share < 1 && along >= 0 && along <= length;
}

/** A soft hold on the angle at which the stack hangs, solved together with the joints. */
function prepareWrist(ball: Ball, load: Load, weight: Weight, settings: Settings, h: number): void {
  const { mass, x, y } = weight;
  const arm = Math.max(1, Math.hypot(x - ball.x, y - ball.y));
  let inertia = 0;
  for (const one of load.balls) {
    inertia += one.inertia + one.mass * ((one.x - ball.x) ** 2 + (one.y - ball.y) ** 2);
  }
  const stiffness = WRIST * mass * GRAVITY * Math.max(LEAST_GRAVITY, settings.gravity) * arm;
  const damping = 2 * WRIST_DAMPING * Math.sqrt((1 + 1 / WRIST) * stiffness * inertia);
  const give = damping + h * stiffness;
  const { wrist } = load;
  wrist.softness = 1 / (h * give);
  wrist.bias = (stiffness * Math.atan2(x - ball.x, y - ball.y)) / give;
  ball.spin += wrist.impulse / ball.inertia;
}

export function solveWrist(ball: Ball, { wrist }: Load): void {
  if (!(ball as SettledBall).swings) return;
  const give = 1 / ball.inertia + wrist.softness;
  const impulse = (wrist.bias - ball.spin - wrist.softness * wrist.impulse) / give;
  wrist.impulse += impulse;
  ball.spin += impulse / ball.inertia;
}

/** Where the ball would touch the snow that is under it now. */
function restingHeight(surface: Surface, ball: Ball): number {
  const { radius } = ball;
  const sole = soleOf(ball);
  let height = Infinity;
  for (let x = ball.x - radius; x <= ball.x + radius; x += CELL) {
    const column = columnAt(surface, x);
    if (column < 0) continue;
    const across = columnX(surface, column) - ball.x;
    if (Math.abs(across) >= radius) continue;
    const below = Math.min(Math.sqrt(radius * radius - across * across), sole);
    height = Math.min(height, supportAt(surface, column, 0) - below);
  }
  return height === Infinity ? -Infinity : height;
}
