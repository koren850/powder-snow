/** Finds the stacks among the balls, to know who wears the face. */
import type { Ball, Bond } from '../model';

const TOUCHING = 1.2; // balls this close, in summed radii, count as resting on each other
const UPRIGHT = Math.cos((45 * Math.PI) / 180); // a head further to the side than this is only a neighbour

export interface Snowman {
  head: Ball;
  body: Ball; // the ball under the head, which carries the arms
  balls: number;
}

/** Whether `ball` is above `under`, near enough to upright to be resting on it and not beside it. */
export function sitsOn(ball: Ball, under: Ball): boolean {
  const rise = under.y - ball.y;
  return rise > 0 && rise >= UPRIGHT * Math.hypot(ball.x - under.x, rise);
}

/** The ball one level down that `ball` sits on. */
function restingOn(ball: Ball, balls: readonly Ball[]): Ball | null {
  if (ball.level < 2 || ball.held) return null;
  let best: Ball | null = null;
  let bestGap = Infinity;
  for (const other of balls) {
    if (other.level !== ball.level - 1 || other.held) continue;
    const gap = Math.hypot(ball.x - other.x, ball.y - other.y) / (ball.radius + other.radius);
    if (sitsOn(ball, other) && gap < TOUCHING && gap < bestGap) {
      best = other;
      bestGap = gap;
    }
  }
  return best;
}

/** The ball joined to `ball` from below: a joint outlasts the levels, which reset when the stack is picked up. */
function joinedUnder(ball: Ball, bonds: readonly Bond[]): Ball | null {
  for (const { a, b } of bonds) {
    const other = a === ball ? b : b === ball ? a : null;
    if (other && sitsOn(ball, other)) return other;
  }
  return null;
}

/** One entry per stack of two or more, found from its top ball. */
export function findSnowmen(balls: readonly Ball[], bonds: readonly Bond[] = []): Snowman[] {
  const bodies = new Map<Ball, Ball>();
  // A ball that only rolls over a finished snowman is not its head.
  const loose = balls.filter((ball) => bonds.every(({ a, b }) => a !== ball && b !== ball));
  for (const ball of balls) {
    const body = joinedUnder(ball, bonds) ?? restingOn(ball, loose);
    if (body) bodies.set(ball, body);
  }
  const carriers = new Set(bodies.values());
  const stackHeight = (ball: Ball): number => {
    const under = bodies.get(ball);
    return under ? 1 + stackHeight(under) : ball.level;
  };
  return [...bodies]
    .filter(([head]) => !carriers.has(head))
    .map(([head, body]) => ({ head, body, balls: Math.max(head.level, stackHeight(head)) }));
}
