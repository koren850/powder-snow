/** What becomes of the balls that a page leaves outside as it gets narrower (architecture, section 3.4). */
import type { Ball, Bond } from '../model';
import type { SettledBall } from './ball';
import { TOUCHING } from './shape';
import { joinedWith } from './stack';

/**
 * Moves what is past the right side of the world back in, each stack in one piece. The side pushes along what is in
 * its way, as a wall would.
 */
export function keepInside(balls: readonly Ball[], bonds: readonly Bond[], width: number): void {
  if (balls.every((ball) => ball.x + ball.radius <= width)) return;
  const rightmostFirst = findStacks(balls, bonds).sort((one, other) => rightOf(other) - rightOf(one));
  const placed: Ball[] = [];
  for (const stack of rightmostFirst) {
    const past = Math.min(wayIn(stack, placed, width), Math.max(0, leftOf(stack)));
    if (past > 0) shift(stack, -past);
    placed.push(...stack);
  }
}

function findStacks(balls: readonly Ball[], bonds: readonly Bond[]): Ball[][] {
  const waiting = new Set(balls);
  const stacks: Ball[][] = [];
  for (const ball of balls) {
    if (!waiting.has(ball)) continue;
    const stack = [...joinedWith([ball], bonds)];
    for (const one of stack) waiting.delete(one);
    stacks.push(stack);
  }
  return stacks;
}

const leftOf = (stack: readonly Ball[]) => Math.min(...stack.map((ball) => ball.x - ball.radius));
const rightOf = (stack: readonly Ball[]) => Math.max(...stack.map((ball) => ball.x + ball.radius));

/** How far left a stack has to go to be inside, and clear of what has been placed there. */
function wayIn(stack: readonly Ball[], placed: readonly Ball[], width: number): number {
  let past = Math.max(0, rightOf(stack) - width);
  // Making way for one can bring it against another, so it is asked again, once for each at most.
  for (let turn = 0; turn < placed.length; turn++) {
    const more = Math.max(...stack.map((ball) => overlapWith(ball, past, placed)));
    if (more <= 0) break;
    past += more;
  }
  return past;
}

/** How much further left than `past` px the ball has to go to be clear of the placed ones it would lie in. */
function overlapWith(ball: Ball, past: number, placed: readonly Ball[]): number {
  let most = 0;
  for (const other of placed) {
    const reach = ball.radius + other.radius;
    const across = Math.sqrt(Math.max(0, reach * reach - (ball.y - other.y) ** 2));
    const apart = other.x - (ball.x - past);
    if (Math.abs(apart) < across - TOUCHING) most = Math.max(most, across - apart);
  }
  return most;
}

/** Moves balls sideways without giving them any speed. The foot of a stack is planted again where it comes to stand. */
export function shift(balls: readonly Ball[], dx: number): void {
  for (const ball of balls as readonly SettledBall[]) {
    ball.x += dx;
    ball.previousX += dx;
    ball.stillX += dx;
    ball.foot = null;
  }
}
