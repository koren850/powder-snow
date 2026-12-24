/** Balls stay where they are put: they freeze where set, a pile holds together, and a heap goes to sleep. */
import { describe, expect, it } from 'vitest';
import { areaForRadius } from '../../src/geometry';
import { createRandom } from '../../src/math';
import type { Ball, Settings } from '../../src/model';
import type { World } from '../../src/world';
import { makeWorld, run } from '../helpers';
import { ball, laySnow, speed } from './scenes';

const GROUND = 900;
const STILL = { growth: 0 };

/** Twelve balls let go 8 px above the pile, one after another at one spot. */
function pile(seed: number, depth: number, changes: Partial<Settings> = {}): World {
  const world = makeWorld({ ...STILL, ...changes });
  if (depth > 0) laySnow(world, 0, () => depth);
  const random = createRandom(seed);
  for (let i = 0; i < 12; i++) {
    const radius = 14 + random() * 6;
    const x = 200 + (random() - 0.5) * 40;
    let top = GROUND - depth;
    for (const other of world.balls.list) {
      if (Math.abs(other.x - x) < other.radius + radius) top = Math.min(top, other.y - other.radius);
    }
    ball(world, x, top - 8 - radius, radius);
    run(world, 0.6);
  }
  run(world, 10);
  return world;
}

/** Balls in the tallest chain of joints, each on the one below. */
function tallest({ balls }: World): number {
  const heightOf = (ball: Ball): number =>
    1 + Math.max(0, ...balls.bonds.filter(({ a }) => a === ball).map(({ b }) => heightOf(b)));
  return Math.max(...balls.list.map(heightOf));
}

/** A ball let go 10 px clear of a resting one, `degrees` from the top. */
function setOn(degrees: number, depth: number): { world: World; low: Ball; up: Ball } {
  const world = makeWorld(STILL);
  if (depth > 0) laySnow(world, 0, () => depth);
  const low = ball(world, 200, GROUND - depth - 18, 18);
  run(world, 1.5);
  const reach = low.radius + 13.5 + 10;
  const angle = (degrees * Math.PI) / 180;
  const up = ball(world, low.x + Math.sin(angle) * reach, low.y - Math.cos(angle) * reach, 13.5);
  run(world, 3);
  return { world, low, up };
}

describe('a ball set on another', () => {
  for (const depth of [0, 20]) {
    for (const degrees of [-15, -10, 5, 10, 15]) {
      it(`sticks when let go ${degrees}° off the top, on ${depth} px of snow`, () => {
        const { world, low, up } = setOn(degrees, depth);
        expect(world.balls.bonds).toHaveLength(1);
        expect(up.y).toBeLessThan(low.y - low.radius);
      });
    }
  }

  it('rolls off when let go far to the side', () => {
    expect(setOn(45, 0).world.balls.bonds).toHaveLength(0);
  });
});

describe('a dumped pile', () => {
  // Where twelve balls end up is chaotic, so one pile in five may send a ball astray. Without the hold that balls have
  // on each other, fewer than half of them stay within the width.
  for (const depth of [0, 20]) {
    it(`mostly stays together on ${depth} px of snow, and always sleeps`, { timeout: 120_000 }, () => {
      const worlds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((seed) => pile(seed, depth));
      const piles = worlds.map((world) => world.balls.list);
      const widths = piles.map((balls) => {
        const xs = balls.map((one) => one.x);
        return Math.max(...xs) - Math.min(...xs);
      });
      expect(widths.filter((width) => width < 320).length).toBeGreaterThanOrEqual(8);
      expect(piles.filter((balls) => balls.length >= 10).length).toBeGreaterThanOrEqual(8);
      // Loose balls may lie higher; frozen together they are never more than three.
      expect(Math.max(...worlds.map(tallest))).toBeLessThanOrEqual(3);
      expect(piles.flat().every((one) => one.asleep)).toBe(true);
    });
  }
});

describe('a blow', () => {
  /** How far a ball gets that is let go moving, from `height` px above bare ground. */
  function tossed(speed: number, height: number, changes: Partial<Settings> = {}): number {
    const world = makeWorld({ ...STILL, ...changes });
    const one = ball(world, 100, GROUND - 14 - height, 14, speed);
    run(world, 12);
    return one.x - 100;
  }

  // A ball tossed by itself keeps its way: without this it stopped where it came down.
  it.each([
    [150, 10, 200],
    [150, 40, 200],
    [300, 40, 700],
  ])('leaves a ball tossed on its own at %i px/s from %i px up to roll on', (speed, height, distance) => {
    expect(tossed(speed, height)).toBeGreaterThan(distance);
  });

  /** How far the upper of two balls gets that rolls off a resting one. */
  function fallenOff(stickiness: number): number {
    const world = makeWorld({ ...STILL, stickiness });
    const low = ball(world, 300, GROUND - 18, 18);
    run(world, 1.5);
    const up = ball(world, low.x + 24, low.y - 45, 14);
    run(world, 10);
    return up.x - low.x;
  }

  it('stops a ball near where it fell off another, unless balls are set not to stick', () => {
    expect(fallenOff(1)).toBeLessThan(150);
    expect(fallenOff(0)).toBeGreaterThan(220);
  });

  it('leaves a ball that was only set rolling to roll on', () => {
    const world = makeWorld(STILL);
    const one = ball(world, 100, GROUND - 14, 14);
    run(world, 1.5);
    Object.assign(one, { vx: 200, asleep: false, calmFor: 0 });
    run(world, 10);
    expect(one.x - 100).toBeGreaterThan(300);
    expect(speed(one)).toBeLessThan(1);
  });
});

it('a ball trembling on the spot falls asleep, however fast it trembles', () => {
  const world = makeWorld(STILL);
  const one = ball(world, 200, GROUND - 14, 14);
  for (let step = 0; step < 90; step++) {
    one.vx = step % 2 === 0 ? 8 : -8; // 8 px/s, over 4 steps less than a pixel
    world.step();
  }
  expect(one.asleep).toBe(true);
});

it('a ball let go on a full stack, a little off its middle, slides down and is not broken', () => {
  const world = makeWorld({ ...STILL, maxStack: 3 });
  world.addSnowman(640, 0, 3, 1);
  run(world, 3);
  const top = world.balls.list.at(-1)!;
  const extra = world.balls.add(top.x + 4, top.y - top.radius - 9, areaForRadius(8));
  world.ledger.created += extra.area;
  run(world, 3);
  expect(world.balls.list).toContain(extra);
  expect(extra.level).toBe(1);
});
