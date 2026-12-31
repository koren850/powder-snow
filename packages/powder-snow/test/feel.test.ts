/** How playing with the snow should feel: growing balls, soft heaps, and a snowman that lasts. */
import { describe, expect, it } from 'vitest';
import { areaForRadius, heightOf } from '../src/geometry';
import { CELL } from '../src/model';
import type { World } from '../src/world';
import { hand, LONG, makeWorld, run, totalSnow } from './helpers';

const GROUND = 0; // index of the ground in the scene
const BOX = 1;

/** World y of the snow top on a surface. */
function snowTop(world: World, index: number, x: number): number {
  const surface = world.scene.surfaces[index]!;
  const column = Math.floor((x - surface.x - surface.field!.start) / CELL);
  return surface.y + surface.field!.base[column]! - surface.field!.depth[column]!;
}

function depthsBetween(world: World, index: number, from: number, to: number): number[] {
  const surface = world.scene.surfaces[index]!;
  const depths: number[] = [];
  for (let x = from; x <= to; x += CELL) {
    depths.push(heightOf(surface.field!, Math.floor((x - surface.x - surface.field!.start) / CELL)));
  }
  return depths;
}

const breaks = (world: World) => world.events.filter((event) => event.type === 'break').length;

describe('a held ball dragged through deep snow', () => {
  it('grows up to the largest size, stays at the hand, and survives the drag and the release', () => {
    const world = makeWorld({ amount: 0 });
    world.pile(18);
    const mouse = hand(world);
    let x = 100;
    mouse.move(x, snowTop(world, GROUND, x) + 3, 0);
    expect(mouse.press()).toBe(true);
    const radii: number[] = [];
    for (const to of [500, 900, 1200, 700, 200, 1000]) {
      const from = x;
      for (let step = 1; step <= 30; step++) {
        x = from + ((to - from) * step) / 30;
        // The pointer is held a little inside the hill just ahead, as a hand does.
        const ahead = Math.min(1290, Math.max(10, x + Math.sign(to - from) * 40));
        mouse.move(x, snowTop(world, GROUND, ahead) + 6, 1 / 30);
      }
      const { ball } = world.balls.grip!;
      radii.push(ball.radius);
      // Where the hand is, unless that is nearer to the bare ground than the ball is thick, or on the snow it presses.
      const { goalY } = world.balls.grip!;
      expect(Math.abs(ball.y - Math.min(goalY, 900 - ball.radius))).toBeLessThan(25);
    }
    expect(radii[0]!).toBeGreaterThan(12);
    expect(radii.at(-1)!).toBeGreaterThan(30);
    expect(radii.at(-1)!).toBeLessThanOrEqual(world.settings.maxRadius + 0.01);
    run(world, 0.3); // still again: thrown, it would roll on over its smooth track and break at the side of the page
    mouse.release();
    run(world, 4);
    expect(world.balls.list).toHaveLength(1);
    expect(breaks(world)).toBe(0);
  });
});

describe('a ball rolling through loose snow', () => {
  it('visibly grows and does not dig itself in', () => {
    const world = makeWorld({ startDepth: 24, amount: 0 });
    run(world, 0.1);
    world.addBall(400, 1, 14, 0, 0);
    run(world, 1.5);
    const [ball] = world.balls.list;
    const before = { area: ball!.area, x: ball!.x, under: ball!.y + ball!.radius };
    ball!.vx = 250;
    ball!.asleep = false;
    ball!.calmFor = 0;
    for (let step = 0; step < 180 && ball!.x - before.x < 140; step++) world.step();
    expect(ball!.area / before.area).toBeGreaterThan(1.18);
    run(world, 3);
    expect(ball!.y + ball!.radius).toBeGreaterThan(before.under - 3);
    expect(ball!.y + ball!.radius).toBeLessThan(before.under + 8);
  });
});

describe('ploughing without pressing', () => {
  it('leaves the box bare and a low, wide heap, losing no snow', () => {
    const world = makeWorld({ startDepth: 24, amount: 0 });
    run(world, 0.1);
    const total = totalSnow(world);
    const mouse = hand(world);
    mouse.move(360, 340, 0);
    mouse.move(360, 394, 0.05);
    mouse.move(640, 394, 1);
    run(world, 2);
    expect(Math.max(...depthsBetween(world, BOX, 400, 600))).toBeLessThan(3);
    const heap = depthsBetween(world, BOX, 650, 960);
    expect(Math.max(...heap)).toBeGreaterThan(28);
    expect(Math.max(...heap)).toBeLessThan(40); // the ball that forms rolls over the rest
    expect(totalSnow(world)).toBeCloseTo(total, 0);
  });

  it('leaves no cliffs in deep ground snow', () => {
    const world = makeWorld({ amount: 0, pickup: 0 });
    world.pile(20);
    const mouse = hand(world);
    const y = snowTop(world, GROUND, 150) + 30;
    mouse.move(150, y - 80, 0);
    mouse.move(150, y, 0.2);
    mouse.move(600, y, 1.2);
    run(world, 2);
    const depths = depthsBetween(world, GROUND, 20, 1280);
    const steepest = Math.max(...depths.slice(4).map((depth, i) => Math.abs(depth - depths[i]!)));
    // Over 12 px of ground.
    expect(steepest).toBeLessThan(24);
  });
});

describe('a 28 px ball dropped from 150 px', () => {
  for (const depth of [0, 24]) {
    it(`breaks on a box with ${depth} px of snow, as measured`, () => {
      const world = makeWorld({ startDepth: depth, amount: 0 });
      run(world, 0.1);
      const ball = world.balls.add(640, 400 - depth - 14 - 150, areaForRadius(14));
      world.ledger.created += ball.area;
      run(world, 2);
      expect(world.balls.list).toHaveLength(0);
    });
  }
});

describe('a snowman in a storm', () => {
  for (const [name, surface, x] of [
    ['on the box', 1, 640],
    ['on the ground', 0, 150],
  ] as const) {
    it(`stands for a minute ${name}`, LONG, () => {
      const world = makeWorld({ startDepth: 24, amount: 1 });
      run(world, 0.1);
      world.addSnowman(x, surface, 3, 1);
      run(world, 3);
      world.setSettings({ ...world.settings, storm: 1 });
      run(world, 60);
      expect(world.balls.list).toHaveLength(3);
      expect(world.balls.bonds).toHaveLength(2);
    });
  }
});
