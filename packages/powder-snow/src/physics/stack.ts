/** What is frozen to what, and where the weight of it lies (architecture, section 4.6). */
import type { Ball, Bond } from '../model';

export interface Weight {
  mass: number;
  x: number; // middle of mass, world px
  y: number;
}

/** These balls and all that are frozen to them, directly or through others. */
export function joinedWith(balls: Iterable<Ball>, bonds: readonly Bond[]): Set<Ball> {
  const found = new Set(balls);
  for (let size = 0; size !== found.size;) {
    size = found.size;
    for (const { a, b } of bonds) {
      if (found.has(b)) found.add(a);
      if (found.has(a)) found.add(b);
    }
  }
  return found;
}

/** This ball and all that is frozen on top of it. */
export function carriedBy(base: Ball, bonds: readonly Bond[]): Set<Ball> {
  const found = new Set([base]);
  for (let size = 0; size !== found.size;) {
    size = found.size;
    for (const { a, b } of bonds) if (found.has(b)) found.add(a);
  }
  return found;
}

export function weigh(balls: Iterable<Ball>): Weight {
  let mass = 0;
  let x = 0;
  let y = 0;
  for (const ball of balls) {
    mass += ball.mass;
    x += ball.mass * ball.x;
    y += ball.mass * ball.y;
  }
  return { mass, x: x / mass, y: y / mass };
}
