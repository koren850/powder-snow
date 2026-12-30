/** Pushing balls along: by a page that gets narrower, or an element that comes at them (architecture, section 3.4). */
import type { Ball, Bond } from '../model';
import type { SettledBall } from './ball';
import { TOUCHING } from './shape';
import { joinedWith } from './stack';

type Axis = 'x' | 'y';

/**
 * Moves what is past the right side of the world back in, each stack in one piece. The side pushes along what is in
 * its way, as a wall would.
 */
export function keepInside(balls: readonly Ball[], bonds: readonly Bond[], width: number): void {
  pushAlong(balls, bonds, 'x', -1, (ball) => ball.x + ball.radius - width, width);
}

/**
 * Pushes stacks one way along an axis, each in one piece and between 0 and `width` if that is sideways: by as much as
 * `past` says a ball of it is past what pushes, and by as much more as it takes to be clear of those pushed before it.
 * They keep clear of the balls in `still` too, which stay where they are. Returns what has moved, and how far.
 */
export function pushAlong(
  balls: readonly Ball[],
  bonds: readonly Bond[],
  axis: Axis,
  way: -1 | 1,
  past: (ball: Ball) => number,
  width = Infinity,
  still: Iterable<Ball> = [],
): Map<Ball, number> {
  const moved = new Map<Ball, number>();
  for (const ball of still) moved.set(ball, 0);
  if (moved.size === 0 && balls.every((ball) => past(ball) <= 0)) return moved;
  const hindmost = (stack: readonly Ball[]) => Math.min(...stack.map((ball) => way * ball[axis] - ball.radius));
  for (const stack of findStacks(balls, bonds).sort((one, other) => hindmost(one) - hindmost(other))) {
    const room =
      axis === 'x' ? Math.min(...stack.map(({ x, radius }) => (way < 0 ? x : width - x) - radius)) : Infinity;
    const by = Math.min(wayOn(stack, moved, axis, way, Math.max(0, ...stack.map(past))), Math.max(0, room));
    if (by <= 0) continue;
    shift(stack, axis, way * by);
    for (const ball of stack) moved.set(ball, by);
  }
  return moved;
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

/** How far a stack has to go, `by` px at least, to be clear of what has been pushed before it. */
function wayOn(stack: readonly Ball[], pushed: ReadonlyMap<Ball, number>, axis: Axis, way: number, by: number): number {
  // Making way for one can bring it against another, so it is asked again, once for each at most.
  for (let turn = 0; turn < pushed.size; turn++) {
    const more = Math.max(...stack.map((ball) => overlapWith(ball, axis, way, by, pushed.keys())));
    if (more <= 0) break;
    by += more;
  }
  return by;
}

/** How much further than `by` px the ball has to go to be clear of the pushed ones it would lie in. */
function overlapWith(ball: Ball, axis: Axis, way: number, by: number, pushed: Iterable<Ball>): number {
  const aside = axis === 'x' ? 'y' : 'x';
  let most = 0;
  for (const other of pushed) {
    const reach = ball.radius + other.radius;
    const across = Math.sqrt(Math.max(0, reach * reach - (ball[aside] - other[aside]) ** 2));
    const ahead = way * (ball[axis] - other[axis]) + by;
    if (Math.abs(ahead) < across - TOUCHING) most = Math.max(most, across - ahead);
  }
  return most;
}

/** Moves balls without giving them any speed. The foot of a stack is planted again where it comes to stand. */
function shift(balls: readonly Ball[], axis: Axis, by: number): void {
  for (const ball of balls as readonly SettledBall[]) {
    ball[axis] += by;
    ball[axis === 'x' ? 'previousX' : 'previousY'] += by;
    if (axis === 'x') ball.stillX += by;
    ball.foot = null;
  }
}
