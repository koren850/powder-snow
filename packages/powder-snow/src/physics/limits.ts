/** How big and how many (architecture, section 4.6), and noticing that a snowman has been built. */
import { areaForRadius } from '../geometry';
import type { Ball, Bond, Settings, WorldEvent } from '../model';
import type { BallSet } from './balls';
import { joinedWith } from './stack';

const SNOWMAN = 3; // balls that make a snowman
const ROUNDING = 1; // px² over the largest size before it counts

/** Breaks the balls that are too large or one too many. */
export function enforceLimits(balls: BallSet, settings: Settings, events: WorldEvent[]): void {
  const largest = areaForRadius(settings.maxRadius) + ROUNDING;
  // Backwards, because breaking removes from the list.
  for (let i = balls.list.length - 1; i >= 0; i--) {
    const ball = balls.list[i]!;
    if (!ball.held && ball.area > largest) balls.breakApart(ball, 'size', events); // nothing breaks in the hand
  }
  while (balls.list.length > settings.maxBalls) {
    const spare = findSpare(balls);
    if (!spare) break;
    balls.breakApart(spare, 'limit', events);
  }
}

/**
 * The ball that is missed least: the oldest loose one, or else the top of the stack that has stood longest, so that
 * no snowman loses its feet. The newest is kept, for it was only just asked for, and so is what the hand carries.
 */
function findSpare({ list, bonds, grip }: BallSet): Ball | undefined {
  const inHand = grip ? joinedWith([grip.ball], bonds) : new Set<Ball>();
  const free = list.filter((ball) => !inHand.has(ball));
  const older = free.length > 1 ? free.slice(0, -1) : free;
  const isLoose = (ball: Ball) => bonds.every(({ a, b }) => a !== ball && b !== ball);
  return older.find(isLoose) ?? older.find((ball) => bonds.every(({ b }) => b !== ball)) ?? older[0];
}

export class SnowmanWatch {
  private readonly announced = new Set<number>(); // by the id of the bottom ball

  /** Reports each chain of three or more joined balls, once. */
  announce(balls: readonly Ball[], bonds: readonly Bond[], events: WorldEvent[]): void {
    const below = (ball: Ball) => bonds.find((bond) => bond.a === ball)?.b;
    for (const bond of bonds) {
      let bottom = bond.b;
      let height = 2;
      // Never taller than all the balls there are, so joints that form a ring cannot go on for ever.
      for (let next = below(bottom); next && height < balls.length; next = below(bottom)) {
        bottom = next;
        height++;
      }
      if (height < SNOWMAN || this.announced.has(bottom.id)) continue;
      this.announced.add(bottom.id);
      events.push({ type: 'snowman', x: bottom.x, y: bottom.y, balls: height });
    }
  }

  forget(ball: Ball): void {
    this.announced.delete(ball.id);
  }
}
