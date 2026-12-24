/** How big, how many and how tall (architecture, section 4.6), and noticing that a snowman has been built. */
import { areaForRadius } from '../geometry';
import type { Ball, Bond, Settings, WorldEvent } from '../model';
import type { BallSet } from './balls';
import { isStill } from './rest';

const CALM_STACK = 0.2; // s of calm before a loose ball counts towards the height of a stack
const SNOWMAN = 3; // balls that make a snowman
const ROUNDING = 1; // px² over the largest size before it counts

/** Breaks the balls that are one too many, too large, or too high in a stack. */
export function enforceLimits(balls: BallSet, settings: Settings, events: WorldEvent[]): void {
  const largest = areaForRadius(settings.maxRadius) + ROUNDING;
  // Backwards, because breaking removes from the list.
  for (let i = balls.list.length - 1; i >= 0; i--) {
    const ball = balls.list[i]!;
    if (ball.held) continue; // nothing breaks in the hand
    if (ball.area > largest) balls.breakApart(ball, 'size', events);
    else if (ball.level > settings.maxStack && isStacked(ball, balls.bonds)) {
      balls.breakApart(ball, 'stack', events);
    }
  }
  while (balls.list.length > settings.maxBalls) {
    const oldest = balls.list.find((ball) => !ball.held);
    if (!oldest) break;
    balls.breakApart(oldest, 'limit', events);
  }
}

/** A ball only flying past the top of a stack is not part of it. */
function isStacked(ball: Ball, bonds: readonly Bond[]): boolean {
  // One on its way off the top is not calm yet, however little way it has made.
  return (ball.calmFor >= CALM_STACK && isStill(ball)) || bonds.some((bond) => bond.a === ball);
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
