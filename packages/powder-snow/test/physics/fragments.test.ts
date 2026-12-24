/** What a broken ball turns into: lumps, fines, powder and patches on walls (architecture, section 4.3). */
import { describe, expect, it } from 'vitest';
import { radiusForArea, radiusOfPiece } from '../../src/geometry';
import { createRandom } from '../../src/math';
import { GRAIN, STEP } from '../../src/model';
import { emitGrain } from '../../src/physics/air/grain-store';
import { rollLump } from '../../src/physics/air/lumps';
import { lumpAreas } from '../../src/physics/burst';
import type { World } from '../../src/world';
import { makeWorld, run, totalSnow } from '../helpers';
import { ball, surface } from './scenes';

const STILL = { growth: 0 };
const CLINGING = { ...STILL, stickiness: 1.3 };

const grains = (world: World, kind: number) =>
  Array.from({ length: world.grains.count }, (_, i) => i)
    .filter((i) => world.grains.kind[i] === kind)
    .map((i) => ({ area: world.grains.area[i]!, x: world.grains.x[i]!, y: world.grains.y[i]! }));

interface Point {
  x: number;
  y: number;
}

function breakOn(world: World): void {
  for (let step = 0; step < 60 && world.events.length === 0; step++) world.step();
  expect(world.events.map((event) => event.type)).toContain('break');
  world.events.length = 0;
}

/** A ball thrown at the left side of the box. */
function atTheWall(world: World, radius = 16): void {
  ball(world, 320 - radius - 3, 450, radius, 1400);
  breakOn(world);
}

const conserved = (world: World) => totalSnow(world) - (world.ledger.created - world.ledger.lost);

describe('the pieces of a broken ball', () => {
  it.each([
    [1, 0.6],
    [2, 0.5],
    [4, 0.125],
  ])('hit at %i times what it could stand: the largest holds %d of it', (force, share) => {
    expect(lumpAreas(1000, force, 1e9, createRandom(1))[0]).toBeCloseTo(1000 * share);
  });

  it('are of at least three sizes, the largest far above the middle one', () => {
    const world = makeWorld(CLINGING);
    ball(world, 640, 400 - 40, 20, 0, 800);
    breakOn(world);
    const widths = Array.from(world.grains.area.subarray(0, world.grains.count), radiusForArea).sort((a, b) => a - b);
    expect(new Set(widths.map(Math.round)).size).toBeGreaterThanOrEqual(3);
    expect(widths.at(-1)!).toBeGreaterThan(2.5 * widths[widths.length >> 1]!);
  });

  it('are no more than 10 px across in snow that does not cling', () => {
    const world = makeWorld(STILL);
    ball(world, 640, 400 - 50, 26, 0, 700);
    breakOn(world);
    const lumps = grains(world, GRAIN.lump);
    expect(lumps.length).toBeGreaterThanOrEqual(3);
    for (const { area } of lumps) expect(2 * radiusOfPiece(area)).toBeLessThan(10.1);
  });

  it('melt into the snow, keep all of it, and let the world rest', () => {
    const world = makeWorld(CLINGING);
    ball(world, 640, 400 - 60, 26, 100, 600);
    breakOn(world);
    run(world, 10);
    expect(world.grains.count).toBe(0);
    expect(Math.abs(conserved(world))).toBeLessThan(1e-6);
    run(world, 10);
    expect(world.resting).toBe(true);
  });

  it.each([200, -200])('lie for at least 2 s as they fell, never rise, and slump one by one: %i px/s', (speed) => {
    const world = makeWorld({ ...STILL, startDepth: 20 });
    ball(world, 640, 200, 20, speed);
    breakOn(world);
    const lying = new Map<number, { x: number; y: number; area: number; steps: number }>(); // a lump by its turn
    const goneAt = new Set<number>(); // half seconds
    for (let step = 0; step < 600; step++) {
      world.step();
      const { count, kind, turn, x, y, area } = world.grains;
      const seen = new Set<number>();
      for (let i = 0; i < count; i++) {
        if (kind[i] !== GRAIN.lying) continue;
        seen.add(turn[i]!);
        const was = lying.get(turn[i]!);
        const steps = (was?.steps ?? 0) + 1;
        if (was) {
          expect(x[i]!).toBe(was.x);
          expect(y[i]!).toBeGreaterThanOrEqual(was.y);
          expect(area[i]!).toBeLessThanOrEqual(was.area);
          if (steps * STEP < 1.9) expect(area[i]!).toBe(was.area);
        }
        lying.set(turn[i]!, { x: x[i]!, y: y[i]!, area: area[i]!, steps });
      }
      for (const [lump, { steps }] of lying) {
        if (seen.has(lump)) continue;
        expect(steps * STEP).toBeGreaterThan(2);
        goneAt.add(Math.floor((step * STEP) / 0.5));
        lying.delete(lump);
      }
    }
    expect(lying.size).toBe(0);
    expect(goneAt.size).toBeGreaterThanOrEqual(2);
    expect(Math.abs(conserved(world))).toBeLessThan(1e-6);
  });

  it('turn slowly enough to be seen turning, and not at all once they lie', () => {
    const world = makeWorld({ ...STILL, startDepth: 20 });
    ball(world, 640, 200, 20, 300);
    breakOn(world);
    const { grains: all } = world;
    for (let step = 0; step < 60; step++) {
      // Told apart by their snow, which changes for none of them in the first second.
      const before = new Map(Array.from({ length: all.count }, (_, i) => [all.area[i]!, all.turn[i]!]));
      world.step();
      for (let i = 0; i < all.count; i++) {
        const was = before.get(all.area[i]!);
        if (was !== undefined) expect(Math.abs(all.turn[i]! - was)).toBeLessThanOrEqual(0.1001);
      }
    }
  });

  it('fall on when what they lie on goes away', () => {
    const world = makeWorld({ ...STILL, startDepth: 20 });
    ball(world, 640, 200, 20);
    breakOn(world);
    run(world, 1.5);
    const heights = grains(world, GRAIN.lying).map(({ y }) => y);
    expect(heights.length).toBeGreaterThan(0);
    world.setSurfaces([]);
    run(world, 0.2);
    for (const { y } of grains(world, GRAIN.lump)) expect(y).toBeGreaterThan(Math.max(...heights));
    expect(grains(world, GRAIN.lying)).toHaveLength(0);
  });

  it('stay on the page and finite when they come down near an end of the box', () => {
    for (const from of [310, 936]) {
      for (let x = from; x < from + 50; x += 2) {
        const world = makeWorld(STILL);
        ball(world, x, 150, 14);
        let before: Point[] = [];
        for (let step = 0; step < 90; step++) {
          world.step();
          const lumps = [...grains(world, GRAIN.lump), ...grains(world, GRAIN.lying)];
          for (const lump of lumps) {
            const moved = Math.min(...before.map((was) => Math.hypot(lump.x - was.x, lump.y - was.y)));
            // Read past the end, the slope was endless, and a lump was at the far side of the page a step later.
            if (before.length > 0) expect(moved).toBeLessThan(40);
          }
          before = lumps;
        }
      }
    }
  });

  it('never fill more places than there are', () => {
    const world = makeWorld({ ...CLINGING, maxBalls: 40 });
    for (let k = 0; k < 10; k++) ball(world, 360 + k * 60, 340, 14, 0, 900);
    let most = 0;
    for (let step = 0; step < 240; step++) {
      world.step();
      most = Math.max(most, world.grains.count);
    }
    expect(most).toBeLessThanOrEqual(world.grains.x.length);
    expect(Math.abs(conserved(world))).toBeLessThan(1e-6);
  });
});

describe('snow stuck on a wall', () => {
  it('stays where the ball hit, then slides off within 10 s', () => {
    const world = makeWorld(CLINGING);
    atTheWall(world);
    const [patch] = grains(world, GRAIN.patch);
    expect(patch).toMatchObject({ x: 320 });
    run(world, 1);
    expect(grains(world, GRAIN.patch)[0]!.y).toBeCloseTo(patch!.y);
    run(world, 9);
    expect(grains(world, GRAIN.patch)).toHaveLength(0);
    expect(Math.abs(conserved(world))).toBeLessThan(1e-6);
  });

  it('is not left by snow that does not cling', () => {
    const world = makeWorld(STILL);
    atTheWall(world);
    expect(grains(world, GRAIN.patch)).toHaveLength(0);
  });

  it('is in no more than 12 places at once', () => {
    const world = makeWorld({ ...CLINGING, maxBalls: 40 });
    for (let k = 0; k < 20; k++) {
      ball(world, 320 - 11, 430 + (k % 5) * 10, 8, 1400);
      run(world, 0.1);
    }
    expect(grains(world, GRAIN.patch).length).toBeLessThanOrEqual(12);
  });

  it('drops when its element goes away', () => {
    const world = makeWorld(CLINGING);
    atTheWall(world);
    world.setSurfaces([]);
    run(world, 0.1);
    expect(grains(world, GRAIN.patch)).toHaveLength(0);
    expect(Math.abs(conserved(world))).toBeLessThan(1e-6);
  });
});

describe('the powder of a burst', () => {
  it('is gone within 2 s and carries no snow', () => {
    const world = makeWorld(STILL);
    atTheWall(world);
    expect(world.dust.length).toBeGreaterThan(0);
    expect(world.dust.length).toBeLessThanOrEqual(40);
    run(world, 2);
    expect(world.dust.length).toBe(0);
  });

  it('is not raised for a visitor who asks for less motion', () => {
    const world = makeWorld(STILL);
    world.reducedMotion = true;
    atTheWall(world);
    expect(world.dust.length).toBe(0);
  });
});

it('a lump that something keeps knocking about lies down all the same', () => {
  const world = makeWorld({ growth: 0, startDepth: 20 });
  emitGrain(world.grains, 640, 370, 60, 0, 100, GRAIN.lump);
  let steps = 0;
  while (world.grains.kind[0] === GRAIN.lump && steps < 600) {
    rollLump(world.grains, 0, surface(world, 1), STEP);
    world.grains.vx[0] = steps++ % 2 ? 60 : -60;
  }
  expect(steps * STEP).toBeLessThan(4);
});
