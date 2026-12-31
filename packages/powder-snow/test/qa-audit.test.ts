/** Faults that people playing with the snow ran into (31 December 2026), each as the smallest world that shows it. */
import { expect, it } from 'vitest';
import { areaForRadius } from '../src/geometry';
import { STEP, type PointerSample, type SurfaceSpec } from '../src/model';
import type { World } from '../src/world';
import { hand, makeWorld, run } from './helpers';

const BOX: SurfaceSpec = { id: 1, x: 300, y: 400, width: 700, height: 90, radius: 20, kind: 'surface', active: true };

function boxes(startDepth: number, ...specs: SurfaceSpec[]): World {
  const world = makeWorld({ startDepth, growth: 0 });
  world.setSurfaces(specs);
  return world;
}

it.each([1000, 1500, 2000])('a finger lifted where a flick of %i px/s meets a ball holds nothing', (pace) => {
  const world = boxes(24, BOX);
  world.addBall(700, 1, 14, 0, 0);
  run(world, 1);
  const ball = world.balls.list[0]!;
  const end = ball.x - ball.radius - 6;
  const finger = (x: number): PointerSample => ({ x, y: ball.y + 6, time: world.age, kind: 'touch' });
  for (let x = end - 160; x < end - pace * STEP; x += pace * STEP) {
    world.hand.move(finger(x));
    world.step();
  }
  world.hand.up(finger(end));
  run(world, 0.5);
  expect(world.balls.grip).toBeNull();
  expect(ball.held).toBe(false);
});

it.each([40, 60, 90])('one low sweep through %i px of snow on an element rolls one ball', (depth) => {
  for (const pace of [80, 300]) {
    const world = boxes(0, BOX);
    world.cover(depth);
    run(world, 0.5);
    const mouse = hand(world);
    mouse.move(340, 397, 0);
    mouse.move(960, 397, 620 / pace);
    expect(world.balls.list).toHaveLength(1);
  }
});

it.each([0.2, 0.4, 1, 3])(
  'a box dragged level through one with snowmen lifts none onto another, in %f s',
  (seconds) => {
    const still = { ...BOX, x: 399, width: 320, radius: 48 };
    const moved = { ...BOX, id: 2, x: 740, width: 300 };
    const world = boxes(0, still, moved);
    for (const x of [470, 570]) world.addSnowman(x, 1, 3, 1);
    run(world, 3);
    const frames = Math.round(seconds * 60);
    for (let frame = 1; frame <= frames; frame++) {
      const before = new Map(world.balls.list.map((ball) => [ball, ball.y]));
      world.setSurfaces([{ ...still }, { ...moved, x: moved.x - (420 * frame) / frames }]);
      world.advance(1 / 60);
      for (const [ball, y] of before) expect(y - ball.y).toBeLessThan(10);
    }
  },
);

it.each([470, 500, 560])('a snowman lifted from x = %i against the underside of a box keeps its head on', (x) => {
  for (const aside of [0, 25, 60]) {
    const box = { ...BOX, x: 400, y: 558, width: 320, height: 96, radius: 48 };
    const world = boxes(0, box);
    world.addSnowman(x, 0, 3, 1);
    run(world, 1.2);
    const mouse = hand(world);
    const middle = world.balls.list[1]!;
    mouse.move(middle.x, middle.y, 0);
    mouse.press();
    mouse.move(x + aside, 600, 0.9); // into the upper half of the box
    run(world, 0.5);
    const { bonds } = world.balls;
    expect(bonds).toHaveLength(2);
    for (const { a, b } of bonds) {
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.75 * (a.radius + b.radius));
    }
  }
});

it('a ball stuck between the end of an element and the side of the page stays round underneath', () => {
  const world = boxes(0, { ...BOX, x: 8, width: 320, radius: 48 });
  const ball = world.balls.add(26, 350, areaForRadius(24.5));
  run(world, 4);
  expect(ball.y).toBeLessThan(400);
  expect(ball.flat).toBe(0);
});

it.each([20, 0])('a ball stuck between two elements with %i px of snow stays round underneath', (depth) => {
  const left = { ...BOX, width: 200 };
  const world = boxes(depth, left, { ...left, id: 2, x: 540 });
  const ball = world.balls.add(520, 370, areaForRadius(28));
  run(world, 4);
  expect(ball.y).toBeLessThan(420);
  expect(ball.flat).toBe(0);
});
