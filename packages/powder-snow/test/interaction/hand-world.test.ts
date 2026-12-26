/** The hand in a whole world: how big a ball gets and how it follows, as measured (behaviour description, Pointer). */
import { describe, expect, it } from 'vitest';
import { STEP } from '../../src/model';
import { areaForRadius } from '../../src/geometry';
import { hand, makeWorld, run, totalSnow } from '../helpers';

const BOX_TOP = 400;

/** A world whose box carries `depth` px of loose snow all over, with no more falling on it. */
function snowedBox(depth: number) {
  const world = makeWorld({ growth: 0 });
  world.scene.surfaces.find((surface) => surface.id === 1)!.field!.depth.fill(depth);
  return world;
}

/** Presses into the snow and drags along the box top, once per entry in `stops`, at 200 px/s. */
function gather(depth: number, stops: number[]) {
  const world = snowedBox(depth);
  const before = totalSnow(world);
  const mouse = hand(world);
  let x = 450;
  mouse.move(x, BOX_TOP - depth / 2, 0);
  expect(mouse.press()).toBe(true);
  for (const stop of stops) {
    mouse.move(stop, BOX_TOP - 4, Math.abs(stop - x) / 200);
    x = stop;
  }
  return { world, diameter: 2 * world.balls.list[0]!.radius, lost: before - totalSnow(world) };
}

describe('gathering a ball by hand', () => {
  it.each([
    ['200 px through 14 px of snow', 14, [650], 24, 34],
    ['600 px back and forth through 22 px', 22, [650, 450, 650], 34, 46],
    ['200 px through 25 px', 25, [650], 36, 50],
  ])('makes a ball of the measured size from %s', (_name, depth, stops, smallest, largest) => {
    const { diameter, lost } = gather(depth, stops);
    expect(diameter).toBeGreaterThanOrEqual(smallest);
    expect(diameter).toBeLessThanOrEqual(largest);
    expect(lost).toBeCloseTo(0, 0);
  });

  it('leaves bare box behind the ball', () => {
    const { world } = gather(14, [650]);
    const box = world.scene.surfaces.find((surface) => surface.id === 1)!.field!;
    const column = Math.floor((550 - 320 - box.start) / 3);
    expect(box.depth[column]).toBeLessThan(2);
  });
});

describe('a held ball follows the hand', () => {
  // Measured on a jump of 100 px: the share of the way left, and the milliseconds after which it was seen.
  it.each([
    [14, [0.59, 0.3, 0.13], [42, 75, 108]],
    [20, [0.71, 0.46, 0.26], [42, 75, 108]],
  ])('at the measured pace with a radius of %i px, without overshooting', (radius, shares, milliseconds) => {
    const world = makeWorld({ growth: 0 });
    const ball = world.balls.add(300, 150, areaForRadius(radius));
    const mouse = hand(world);
    mouse.move(300, 150, 0);
    expect(mouse.press()).toBe(true);
    run(world, 0.2);
    mouse.move(400, 150, 0);

    const left = [1];
    for (let step = 1; step <= 30; step++) {
      world.step();
      left.push((400 - ball.x) / 100);
    }
    expect(Math.min(...left)).toBeGreaterThan(-0.005);
    shares.forEach((share, index) => {
      const step = left.findIndex((value) => value <= share);
      const passed = step - 1 + (left[step - 1]! - share) / (left[step - 1]! - left[step]!);
      // The description asks for 10 %; half a step more covers the reading between two steps.
      expect(Math.abs(passed * STEP * 1000 - milliseconds[index]!)).toBeLessThan(milliseconds[index]! * 0.1 + 8);
    });
  });
});

describe('letting go', () => {
  it('throws the ball the way the hand was moving', () => {
    const world = makeWorld({ growth: 0 });
    const ball = world.balls.add(300, 150, areaForRadius(14));
    const mouse = hand(world);
    mouse.move(300, 150, 0);
    mouse.press();
    mouse.move(600, 150, 0.5);
    mouse.release();
    expect(ball.vx).toBeGreaterThan(450);
    expect(ball.vx).toBeLessThan(750);
  });
});

describe('a pointer that jumps across the page, as on a remote screen', () => {
  it('shoots no snow through the page', () => {
    const world = makeWorld({ startDepth: 20, growth: 0 });
    world.setSurfaces([]);
    run(world, 2);
    world.hand.move({ x: 200, y: 892, time: 1, kind: 'mouse' });
    world.step();
    world.hand.move({ x: 1000, y: 893, time: 1.001, kind: 'mouse' });
    let highest = 900;
    for (let step = 0; step < 60; step++) {
      world.step();
      highest = Math.min(highest, ...world.grains.y.subarray(0, world.grains.count));
    }
    expect(highest).toBeLessThan(890);
    expect(highest).toBeGreaterThan(600);
  });

  it('does not smash the snowman it carries', () => {
    const world = makeWorld({ growth: 0 });
    world.resize(1300, 3000, true);
    world.addSnowman(100, 0, 3, 1);
    run(world, 1);
    const [base] = world.balls.list;
    const mouse = hand(world);
    mouse.move(base!.x, base!.y, 0);
    mouse.press();
    run(world, 0.1);
    mouse.move(1250, 100, 0);
    run(world, 1);
    expect(world.events.filter((event) => event.type === 'break')).toHaveLength(0);
  });
});
