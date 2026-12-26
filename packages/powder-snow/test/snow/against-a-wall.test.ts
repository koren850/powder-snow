/** Snow piled at the side of the page, where it can only slide one way. */
import { describe, expect, it } from 'vitest';
import { CELL, STEP } from '../../src/model';
import { ownHeights } from '../../src/snow/field';
import type { World } from '../../src/world';
import { hand, makeWorld, run, totalSnow } from '../helpers';

const REACH = 3; // columns over which a slope is read, so that a ball's edge does not count as a face

function groundDepths(world: World): Float64Array {
  return ownHeights(world.scene.surfaces.find((surface) => surface.kind === 'ground')!.field!);
}

/** The steepest angle, in degrees, in the 240 px next to the left side of the page. */
function steepestNearWall(world: World): number {
  const near = groundDepths(world).slice(0, 80);
  const rises = Array.from(near.slice(REACH), (depth, i) => Math.abs(depth - near[i]!) / (REACH * CELL));
  return (Math.atan(Math.max(...rises)) * 180) / Math.PI;
}

describe('snow against the side of the page', () => {
  it.each([20, 35, 60])('slides down when the pointer cuts a heap off %i px from the wall', (cutAt) => {
    const world = makeWorld({ startDepth: 60, growth: 0, pickup: 0 });
    const pointer = hand(world);
    for (let push = 0; push < 4; push++) {
      pointer.move(700, 700, 0);
      pointer.move(700, 885, 0.2);
      pointer.move(30, 885, 0.7);
      pointer.move(30, 500, 0.2);
      run(world, 1);
    }
    pointer.move(cutAt, 500, 0);
    pointer.move(cutAt, 890, 0.5);
    pointer.move(500, 890, 0.5);
    pointer.move(500, 500, 0.1);
    run(world, 5);
    // What was left used to count as pressed, and stood at 56 to 64 degrees for good.
    expect(steepestNearWall(world)).toBeLessThan(45);
  });

  it.each([1200, 1800])('rises as fast as a hand at %i px/s pushes it there, not all at once', (speed) => {
    const world = makeWorld({ growth: 0, pickup: 0 });
    world.scene.surfaces[0]!.field!.depth.fill(40);
    const pointer = hand(world);
    let fastest = 0;
    for (let push = 0; push < 3; push++) {
      pointer.move(100, 600, 0);
      run(world, 0.4);
      pointer.move(100, 880, 0.2);
      const steps = Math.round(1200 / speed / STEP);
      for (let step = 1; step <= steps; step++) {
        const before = groundDepths(world);
        pointer.move(100 + (1200 * step) / steps, 880, STEP);
        groundDepths(world).forEach((height, column) => (fastest = Math.max(fastest, height - before[column]!)));
      }
      run(world, 1);
      pointer.move(1300, 600, 0.3);
    }
    // A bank as steep as snow lies passes at that pace. It was 48 and 57 px: the heap shot up as the bank reached it.
    expect(fastest).toBeLessThan(1.35 * speed * STEP);
  });

  it.each([0, 4, 14, 24, 40])('is not thrown back onto a box %i px from it, to stand there as a needle', (x) => {
    for (const seed of [1, 2, 3, 4]) expectNoNeedle(x, seed);
  });

  function expectNoNeedle(x: number, seed: number): void {
    const world = makeWorld({}, seed);
    world.setSurfaces([{ id: 1, x, y: 400, width: 300, height: 110, radius: 20, kind: 'surface', active: true }]);
    world.pile(13);
    world.setSettings({ ...world.settings, growth: 0, pickup: 0 });
    run(world, 1);
    const pointer = hand(world);
    pointer.move(x + 280, 330, 0);
    pointer.move(x + 280, 392, 0.1);
    const { field } = world.scene.surfaces.find((surface) => surface.id === 1)!;
    let tallest = 0;
    for (let step = 1; step <= 36; step++) {
      pointer.move(x + 280 - (270 * step) / 36, 392, STEP);
      tallest = Math.max(tallest, ...ownHeights(field!));
    }
    const settle = (steps: number) => {
      for (let step = 0; step < steps; step++) {
        world.step();
        tallest = Math.max(tallest, ...ownHeights(field!));
      }
    };
    const inTheAir = () => world.grains.y.subarray(0, world.grains.count).filter((height) => height < 510).length;
    settle(180);
    // A late slide sheds up to 9 crumbs. Going round, there were 78 and more.
    expect(inTheAir()).toBeLessThan(20);
    settle(420);
    expect(inTheAir()).toBe(0);
    // Up to 949 px: crumbs went round between the wall and the end of the box, up on the heap each time.
    expect(tallest).toBeLessThan(120);
  }

  it('never shoots up as a needle when balls burst there', () => {
    const world = makeWorld({ startDepth: 60, growth: 0, pickup: 0 });
    let most = 0;
    const before = totalSnow(world);
    let added = 0;
    for (let ball = 0; ball < 8; ball++) {
      const had = totalSnow(world);
      world.addBall(260, null, 20, -1200, -300);
      added += totalSnow(world) - had;
      for (let step = 0; step < 60; step++) {
        const was = groundDepths(world).slice(0, 4);
        world.step();
        most = Math.max(
          most,
          ...groundDepths(world)
            .slice(0, 4)
            .map((depth, i) => depth - was[i]!),
        );
      }
    }
    // A hundred crumbs landing on the same spot raised it by 160 px in one step.
    expect(most).toBeLessThan(30);
    expect(totalSnow(world)).toBeCloseTo(before + added, 3);
  });
});
