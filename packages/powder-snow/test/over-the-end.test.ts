/** Snow pushed over an end of an element leaves from the snow there, and never out of the empty air beside or above it. */
import { expect, it } from 'vitest';
import { STEP, type SurfaceSpec } from '../src/model';
import { columnTop, columnX } from '../src/snow/field';
import type { World } from '../src/world';
import { hand, makeWorld, run } from './helpers';

const CARD: SurfaceSpec = { id: 1, x: 400, y: 500, width: 310, height: 100, radius: 20, kind: 'surface', active: true };
const PILL: SurfaceSpec = { ...CARD, radius: 48 };
const NEAR = 12; // px from the snow or a ball that a crumb may start at

/** Px from a spot to the nearest snow or ball. */
function fromSnow({ balls, scene }: World, x: number, y: number): number {
  let nearest = Infinity;
  for (const ball of balls.list) nearest = Math.min(nearest, Math.hypot(ball.x - x, ball.y - y) - ball.radius);
  for (const surface of scene.surfaces) {
    for (let column = 0; column < surface.field!.columns; column++) {
      const above = Math.max(0, columnTop(surface, column) - y);
      nearest = Math.min(nearest, Math.hypot(columnX(surface, column) - x, above));
    }
  }
  return nearest;
}

/** Steps the world and returns how far from any snow the furthest of the crumbs started that the step threw. */
function furthestStart(world: World, step: () => void): { thrown: number; furthest: number } {
  const { grains } = world;
  const spots = (x: Float32Array, y: Float32Array) => Array.from({ length: grains.count }, (_, i) => `${x[i]},${y[i]}`);
  const before = new Set(spots(grains.x, grains.y));
  step();
  // In its first step a crumb has come from where it was thrown, any other from where the last step left it.
  const fresh = spots(grains.previousX, grains.previousY).flatMap((spot, i) => (before.has(spot) ? [] : [i]));
  const starts = fresh.map((i) => fromSnow(world, grains.previousX[i]!, grains.previousY[i]!));
  return { thrown: fresh.length, furthest: Math.max(0, ...starts) };
}

it.each([
  ['card', CARD, 8],
  ['card', CARD, 80],
  ['pill', PILL, 8],
  ['pill', PILL, 80],
] as const)('a ball rolled over the end of a %s throws no crumb out of the air (%#)', (_name, box, pace) => {
  const world = makeWorld({ growth: 0, startDepth: 0 });
  world.setSurfaces([{ ...box }]);
  world.cover(32);
  run(world, 0.5);
  world.addBall(600, 1, 28, 0, 0);
  run(world, 1);
  const { x, y } = world.balls.list[0]!;
  const low = box.y - 5; // pulled down into the snow, as a hand does that rolls it
  const mouse = hand(world);
  mouse.move(x, y, 0);
  mouse.press();
  let thrown = 0;
  let furthest = 0;
  for (let at = x; at < 720; at += pace * STEP) {
    const result = furthestStart(world, () => mouse.move(at, low, STEP));
    thrown += result.thrown;
    furthest = Math.max(furthest, result.furthest);
  }
  expect(thrown).toBeGreaterThan(50);
  expect(furthest).toBeLessThan(NEAR);
});
