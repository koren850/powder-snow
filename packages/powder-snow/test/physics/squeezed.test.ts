/** Balls and crumbs that an element comes down on (architecture, section 4.7). */
import { describe, expect, it } from 'vitest';
import { closestOnRounded } from '../../src/geometry';
import type { SurfaceSpec } from '../../src/model';
import type { World } from '../../src/world';
import { makeWorld, run, totalSnow } from '../helpers';
import { ball, GROUND, surface } from './scenes';

const BOX: SurfaceSpec = { id: 1, x: 320, y: 400, width: 656, height: 100, radius: 20, kind: 'surface', active: true };
const PAGE_WIDE: SurfaceSpec = { ...BOX, x: -20, width: 1400, radius: 0 };

/** Px that the ball deepest in the element is inside it. */
function deepest(world: World): number {
  const box = surface(world, BOX.id);
  const depths = world.balls.list.map(({ x, y, radius }) => radius - closestOnRounded(box, box.radius, x, y).distance);
  return Math.max(0, ...depths);
}

function lowerOnto(world: World, box: SurfaceSpec, gap: number): void {
  const [from, to] = [box.y, GROUND - gap - box.height];
  for (let step = 1; step <= 20; step++) {
    world.setSurfaces([{ ...box, y: from + ((to - from) * step) / 20 }]);
    world.step();
  }
}

describe('an element that comes down on balls', () => {
  it.each([
    ['to the bottom of the page', BOX, 0],
    ['to just above it', BOX, 8],
    ['less far than a ball is high', BOX, 20],
    ['over the whole width of the page', PAGE_WIDE, 8],
  ])('%s crushes them, and the snow comes to rest', (_, box, gap) => {
    const world = makeWorld({ growth: 0 });
    world.setSurfaces([box]);
    world.cover(12);
    world.addSnowman(640, 0, 3, 1);
    ball(world, 460, 860, 20);
    run(world, 2);
    lowerOnto(world, box, gap);
    run(world, 25);
    expect(deepest(world)).toBeLessThan(3);
    expect(world.grains.count).toBe(0);
    expect(world.resting).toBe(true);
    expect(totalSnow(world)).toBeCloseTo(world.ledger.created - world.ledger.lost, 2);
  });

  it('does the same when it appears over them', () => {
    const world = makeWorld({ growth: 0 });
    ball(world, 640, 860, 20);
    run(world, 2);
    world.setSurfaces([{ ...BOX, y: GROUND - BOX.height }]);
    run(world, 1);
    expect(world.balls.list).toHaveLength(0);
  });

  it('leaves those alone that have room under it', () => {
    const world = makeWorld({ growth: 0 });
    world.setSurfaces([BOX]);
    ball(world, 640, 860, 20);
    run(world, 2);
    lowerOnto(world, BOX, 60);
    run(world, 5);
    expect(world.balls.list).toHaveLength(1);
  });
});
