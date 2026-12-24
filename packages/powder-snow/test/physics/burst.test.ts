/** Where a broken ball's snow goes (architecture, section 4.6). */
import { describe, expect, it } from 'vitest';
import { closestOnRounded, radiusOfPiece } from '../../src/geometry';
import { CELL, GRAIN, STEP, type Ball } from '../../src/model';
import { ownHeights } from '../../src/snow/field';
import { emitGrain } from '../../src/physics/air/grains';
import type { World } from '../../src/world';
import { makeWorld, run, totalSnow } from '../helpers';
import { ball, surface } from './scenes';

const STILL = { growth: 0 };

/** Steps until something breaks, and then once more. */
function breakOn(world: World): void {
  for (let step = 0; step < 60 && world.events.length === 0; step++) world.step();
  expect(world.events.map((event) => event.type)).toContain('break');
  world.step();
}

const crumbs = (world: World) =>
  Array.from({ length: world.grains.count }, (_, i) => ({
    x: world.grains.x[i]!,
    y: world.grains.y[i]!,
    vx: world.grains.vx[i]!,
    vy: world.grains.vy[i]!,
  }));

const meanSpeed = (world: World) =>
  crumbs(world).reduce((sum, { vx, vy }) => sum + Math.hypot(vx, vy), 0) / world.grains.count;

describe('a burst', () => {
  it('flies faster after a harder hit', () => {
    const after = (speed: number) => {
      const world = makeWorld(STILL);
      ball(world, 640, 400 - 17, 14, 0, speed);
      breakOn(world);
      run(world, 0.1); // the last of the pieces have arrived and been thrown off by then
      return meanSpeed(world);
    };
    expect(after(700)).toBeGreaterThan(130);
    expect(after(1500) / after(600)).toBeGreaterThan(1.5);
  });

  it.each([8, 14, 26])('of radius %i starts as the ball, not as a pancake: its far side goes on falling', (radius) => {
    const world = makeWorld(STILL);
    const speed = 700;
    const thrown = ball(world, 640, 400 - radius - 3, radius, 0, speed);
    const from = thrown.y;
    for (let step = 0; step < 60 && world.events.length === 0; step++) world.step();
    // One step later: what was further from the hit than the ball goes in a step is still on its way, side by side.
    const { count, age, x, y } = world.grains;
    const waiting = Array.from({ length: count }, (_, i) => i).filter((i) => age[i]! < 0);
    expect(waiting.length).toBeGreaterThan(count / 10);
    for (const i of waiting) {
      expect(Math.hypot(x[i]! - 640, y[i]! - from - speed * STEP)).toBeLessThan(radius + 1);
    }
    expect(400 - Math.min(...waiting.map((i) => y[i]!))).toBeGreaterThan(2 * radius - speed * STEP - 3);
    run(world, 0.1);
    expect(age.subarray(0, world.grains.count).every((value) => value >= 0)).toBe(true);
  });

  it.each([14, 18, 24])('of radius %i leaves about as much snow as the ball was, in a low heap', (radius) => {
    for (const startDepth of [0, 20, 40]) {
      const world = makeWorld({ ...STILL, startDepth });
      const { field } = surface(world, 1);
      const before = ownHeights(field!);
      ball(world, 650, 400 - startDepth - radius - 150, radius);
      run(world, 10);
      expect(world.resting).toBe(true);
      const raised = ownHeights(field!).map((height, column) => Math.max(0, height - before[column]!));
      const discs = (raised.reduce((sum, height) => sum + height, 0) * CELL) / (Math.PI * radius ** 2);
      expect(discs).toBeGreaterThan(1);
      expect(discs).toBeLessThan(1.7); // it was 3: a packed ball came down as fluff
      expect(Math.max(...raised)).toBeLessThan(1.05 * radius); // it was up to 1.7
    }
  });

  it('does not swell once all of it is down: snow and lumps together keep their size', () => {
    const world = makeWorld({ ...STILL, startDepth: 20 });
    const { field } = surface(world, 1);
    ball(world, 650, 400 - 20 - 14 - 150, 14);
    breakOn(world);
    const { grains } = world;
    const lying = () => grains.kind.subarray(0, grains.count).every((kind) => kind === GRAIN.lying);
    for (let step = 0; step < 120 && !lying(); step++) world.step();
    expect(grains.count).toBeGreaterThan(0);
    const size = () => {
      const lumps = Array.from(grains.area.subarray(0, grains.count), (area) => Math.PI * radiusOfPiece(area) ** 2);
      return [...ownHeights(field!)].reduce((sum, h) => sum + h * CELL, 0) + lumps.reduce((sum, area) => sum + area, 0);
    };
    const whole = size();
    for (let step = 0; step < 600; step++) {
      const was = ownHeights(field!);
      world.step();
      const now = ownHeights(field!);
      expect(Math.max(...now.map((height, column) => height - was[column]!))).toBeLessThan(1);
      expect(Math.abs(size() - whole)).toBeLessThan(0.1 * Math.PI * 14 ** 2);
    }
    expect(grains.count).toBe(0);
  });

  it('leaves its heap where it hit, not two with a hole between them', () => {
    const holes = [500, 560, 620, 680, 740, 800].map((x) => {
      const world = makeWorld({ ...STILL, startDepth: 14 });
      const before = ownHeights(surface(world, 1).field!);
      ball(world, x, 400 - 14 - 16 - 20, 16, 0, 800);
      breakOn(world);
      run(world, 7);
      const heap = [...ownHeights(surface(world, 1).field!)].map((height, column) => height - before[column]!);
      const deepest = Math.max(
        ...heap.map((height, at) => Math.min(Math.max(...heap.slice(0, at + 1)), Math.max(...heap.slice(at))) - height),
      );
      return deepest / Math.max(...heap);
    });
    // The deepest hole as a share of the heap's height: 0.7 on average when all of the ball flew off to the sides.
    expect(holes.reduce((sum, hole) => sum + hole, 0) / holes.length).toBeLessThan(0.5);
  });

  it('on an upright face lets some of its snow drop down along it', () => {
    const world = makeWorld(STILL);
    ball(world, 320 - 40, 450, 18, 1300);
    breakOn(world);
    run(world, 0.2);
    const gaps = crumbs(world).map(({ x }) => 320 - x);
    expect(Math.min(...gaps)).toBeLessThan(10);
    expect(Math.max(...gaps)).toBeGreaterThan(40);
  });

  it('leaves a low mound under a big ball, not a heap as tall as the ball', () => {
    const world = makeWorld({ ...STILL, startDepth: 20 });
    const before = Math.max(...surface(world, 1).field!.depth);
    ball(world, 640, 400 - 20 - 26 - 40, 26, 0, 800);
    breakOn(world);
    run(world, 10);
    expect(Math.max(...surface(world, 1).field!.depth) - before).toBeLessThan(52 - 4);
  });

  it('of a big ball thrown gently at the page side leaves no column over 85 px', () => {
    for (const [y, speed] of [
      [780, 600],
      [600, 700],
      [300, 900],
    ] as const) {
      const world = makeWorld(STILL);
      ball(world, 29, y, 26, -speed);
      breakOn(world);
      run(world, 15);
      expect(Math.max(...surface(world, 0).field!.depth)).toBeLessThan(85);
    }
  });

  it.each([
    ['the side of the box', 320 - 17, 450, 900],
    ['the side of the page', 17, 700, -900],
  ])('against %s leaves no crumb inside it, comes to rest, and leaves no tower', (_, x, y, vx) => {
    const world = makeWorld(STILL);
    ball(world, x, y, 14, vx);
    breakOn(world);
    const box = surface(world, 1);
    run(world, 3);
    for (const crumb of crumbs(world)) {
      expect(closestOnRounded(box, box.radius, crumb.x, crumb.y).distance).toBeGreaterThan(-1);
    }
    run(world, 17);
    expect(world.resting).toBe(true);
    expect(Math.max(...surface(world, 0).field!.depth)).toBeLessThan(40);
    expect(Math.abs(totalSnow(world) - (world.ledger.created - world.ledger.lost))).toBeLessThan(1);
  });

  it('leaves no crumb hopping for ever between balls that leave no room to land', () => {
    const world = makeWorld(STILL);
    for (const x of [600, 625, 650, 675]) ball(world, x, 400 - 13, 13);
    run(world, 3);
    for (let i = 0; i < 40; i++) {
      emitGrain(world.grains, 595 + i * 2, 340, (i % 5) * 8 - 16, 0, 5);
      world.ledger.created += 5;
    }
    run(world, 8);
    expect(world.grains.count).toBe(0);
  });

  it('goes round a snowman, not through it', () => {
    const world = makeWorld(STILL);
    world.addSnowman(640, 1, 3, 1);
    run(world, 3);
    const snowman = world.balls.list.map(({ x, y, radius }) => ({ x, y, radius }));
    const base = snowman[0]!;
    const inside = (crumb: { x: number; y: number }, ball: Pick<Ball, 'x' | 'y' | 'radius'>) =>
      Math.hypot(crumb.x - ball.x, crumb.y - ball.y) < ball.radius - 2;

    world.events.length = 0;
    ball(world, base.x - base.radius - 20, base.y - 6, 10, 1100);
    breakOn(world);
    let most = 0;
    for (let step = 0; step < 1 / STEP; step++) {
      most = Math.max(most, crumbs(world).filter((crumb) => snowman.some((one) => inside(crumb, one))).length);
      world.step();
    }
    expect(most).toBeLessThan(world.balls.list.length * 3);
    run(world, 19);
    expect(world.resting).toBe(true);
  });
});
