/** Finds the stacks among the balls, to know who wears the face. */
import type { Ball } from '../model';

const TOUCHING = 1.2; // balls this close, in summed radii, count as resting on each other
const UPRIGHT = Math.cos((45 * Math.PI) / 180); // a head further to the side than this is only a neighbour

export interface Snowman {
  head: Ball;
  body: Ball; // the ball under the head, which carries the arms
  balls: number;
}

/** The ball one level down that `ball` sits on. */
function ballUnder(ball: Ball, balls: readonly Ball[]): Ball | null {
  let best: Ball | null = null;
  let bestGap = Infinity;
  for (const other of balls) {
    if (other.level !== ball.level - 1 || other.held) continue;
    const gap = Math.hypot(ball.x - other.x, ball.y - other.y) / (ball.radius + other.radius);
    const upright = other.y - ball.y >= UPRIGHT * Math.hypot(ball.x - other.x, ball.y - other.y);
    if (upright && gap < TOUCHING && gap < bestGap) {
      best = other;
      bestGap = gap;
    }
  }
  return best;
}

/** One entry per stack of two or more, found from its top ball. */
export function findSnowmen(balls: readonly Ball[]): Snowman[] {
  const bodies = new Map<Ball, Ball>();
  const carriers = new Set<Ball>();
  for (const ball of balls) {
    if (ball.level < 2 || ball.held) continue;
    const body = ballUnder(ball, balls);
    if (!body) continue;
    bodies.set(ball, body);
    carriers.add(body);
  }
  return [...bodies].filter(([head]) => !carriers.has(head)).map(([head, body]) => ({ head, body, balls: head.level }));
}
