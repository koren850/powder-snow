/** What a broken ball turns into: lumps, fines, powder and patches on walls (architecture, section 4.3). */
import { describe, expect, it } from 'vitest';
import { radiusForArea } from '../../src/geometry';
import { createRandom } from '../../src/math';
import { GRAIN } from '../../src/model';
import { lumpAreas } from '../../src/physics/burst';
import type { World } from '../../src/world';
import { makeWorld, run, totalSnow } from '../helpers';
import { ball } from './scenes';

const STILL = { growth: 0 };
const CLINGING = { ...STILL, stickiness: 1.3 };

const grains = (world: World, kind: number) =>
  Array.from({ length: world.grains.count }, (_, i) => i)
    .filter((i) => world.grains.kind[i] === kind)
    .map((i) => ({ area: world.grains.area[i]!, x: world.grains.x[i]!, y: world.grains.y[i]! }));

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
    for (const { area } of lumps) expect(2 * radiusForArea(area)).toBeLessThan(10.1);
  });

  it('melt into the snow, keep all of it, and let the world rest', () => {
    const world = makeWorld(CLINGING);
    ball(world, 640, 400 - 60, 26, 100, 600);
    breakOn(world);
    run(world, 10);
    expect(world.grains.count).toBe(0);
    expect(Math.abs(conserved(world))).toBeLessThan(1);
    run(world, 10);
    expect(world.resting).toBe(true);
  });

  it('slump where they lie and are gone within 3 s', () => {
    const world = makeWorld(CLINGING);
    ball(world, 640, 400 - 40, 26, 0, 600);
    breakOn(world);
    let before = grains(world, GRAIN.lump).reduce((sum, lump) => sum + lump.area, 0);
    expect(before).toBeGreaterThan(0);
    for (let step = 0; step < 180; step++) {
      world.step();
      const lumps = grains(world, GRAIN.lump).reduce((sum, lump) => sum + lump.area, 0);
      expect(lumps).toBeLessThanOrEqual(before + 0.01); // what they give away never comes back to them
      before = lumps;
    }
    expect(before).toBe(0);
    expect(Math.abs(conserved(world))).toBeLessThan(1);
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
    expect(Math.abs(conserved(world))).toBeLessThan(1);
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
    expect(Math.abs(conserved(world))).toBeLessThan(1);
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
    expect(Math.abs(conserved(world))).toBeLessThan(1);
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
