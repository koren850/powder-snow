/** Dragging, swiping and throwing at snowmen (architecture, sections 4.5 and 5). */
import { describe, expect, it } from 'vitest';
import type { World } from '../../src/world';
import { hand, makeWorld, run } from '../helpers';
import { ball, laySnow, speed } from './scenes';

const BOX = 1;

/** A sleeping snowman, or a single ball, on 10 px of loose snow on the box. */
function standing(x: number, balls: 1 | 3): World {
  const world = makeWorld({ growth: 0 });
  laySnow(
    world,
    BOX,
    () => 10,
    () => 0,
  );
  if (balls === 1) world.addBall(x, BOX, 14, 0, 0);
  else world.addSnowman(x, BOX, 3, 1);
  run(world, 2);
  return world;
}

/** Moves a hovering pointer level through the ball, two samples a step. Returns the fastest any ball went. */
function swipe(world: World, index: number, pace: number): number {
  const { y } = world.balls.list[index]!;
  const mouse = hand(world);
  mouse.move(420, y - 150, 0);
  run(world, 0.4);
  mouse.move(420, y, 0.4);
  run(world, 0.4);
  let fastest = 0;
  let time = world.age;
  for (let x = 420; x < 680;) {
    for (let sample = 0; sample < 2; sample++) {
      x = Math.min(680, x + pace / 120);
      time += 1 / 120;
      world.hand.move({ x, y, time, kind: 'mouse' });
    }
    world.step();
    fastest = Math.max(fastest, ...world.balls.list.map(speed));
  }
  return fastest;
}

describe('a snowman dragged by its bottom ball', () => {
  for (const distance of [25, 100]) {
    it(`stays upright over ${distance} px, and stands where it is put down`, () => {
      const world = standing(350, 3);
      const base = world.balls.list[0]!;
      const mouse = hand(world);
      mouse.move(base.x, base.y, 0);
      expect(mouse.press()).toBe(true);
      run(world, 0.25);
      mouse.move(base.x + distance, base.y, 1.5);
      mouse.release();
      run(world, 2);
      expect(world.balls.bonds).toHaveLength(2);
      const top = world.balls.list[2]!;
      expect(Math.abs(top.x - base.x)).toBeLessThan(2);
    });
  }
});

describe('a snowman carried by its bottom ball', () => {
  for (const pace of [400, 1200]) {
    it(`stays whole when the hand sets off at ${pace} px/s, and stands where it is put down`, () => {
      const world = standing(500, 3);
      const { x, y } = world.balls.list[0]!;
      const mouse = hand(world);
      mouse.move(x, y, 0);
      expect(mouse.press()).toBe(true);
      mouse.move(x + 150, y - 150, 150 / pace);
      run(world, 0.4);
      expect(world.balls.bonds).toHaveLength(2);
      mouse.move(x + 150, y - 4, 0.6);
      run(world, 0.2);
      mouse.release();
      run(world, 2);
      expect(world.balls.bonds).toHaveLength(2);
    });
  }
});

describe('a quick swipe of the pointer', () => {
  for (const pace of [1200, 2500]) {
    it(`moves a ball it crosses at ${pace} px/s, within the push limit`, () => {
      const world = standing(550, 1);
      const fastest = swipe(world, 0, pace);
      run(world, 1);
      expect(world.balls.list[0]!.x).toBeGreaterThan(600);
      expect(fastest).toBeLessThan(601);
    });

    it(`knocks a snowman apart at ${pace} px/s`, () => {
      const world = standing(550, 3);
      swipe(world, 1, pace);
      // It may go over as one and burst where it lands, which takes it a second.
      run(world, 1);
      expect(world.balls.bonds.length).toBeLessThan(2);
    });
  }
});

describe('a pointer hitting a ball on the bare box', () => {
  /** The fastest the ball goes, and the steps until it has 90 % of what the pointer gives it. */
  function hit(radius: number, pace: number) {
    const world = makeWorld({ growth: 0 });
    const target = ball(world, 560, 400 - radius, radius);
    run(world, 1);
    const mouse = hand(world);
    mouse.move(400, 400 - radius, 0);
    let fastest = 0;
    let gaining = 0;
    const steps = Math.round((300 / pace) * 60);
    for (let step = 1; step <= steps; step++) {
      mouse.move(400 + (300 * step) / steps, 400 - radius, 1 / 60);
      fastest = Math.max(fastest, target.vx);
      if (target.vx > 1 && fastest < 0.9 * Math.min(600, pace)) gaining++;
    }
    return { fastest, gaining };
  }

  it.each([10, 16, 24, 32])('sends one of radius %i off no slower for a harder hit, up to 600 px/s', (radius) => {
    let last = 0;
    for (const pace of [250, 450, 600, 800, 1200, 2000, 3000]) {
      const { fastest } = hit(radius, pace);
      expect(fastest).toBeGreaterThan(last - 1);
      expect(fastest).toBeLessThan(601);
      last = fastest;
    }
    expect(last).toBeGreaterThan(550);
  });

  it('gets a heavy one going more slowly than a light one', () => {
    expect(hit(32, 250).gaining).toBeGreaterThan(2 * hit(10, 250).gaining);
  });
});

it('a heavy snowman stays whole when its base is jerked to and fro', () => {
  const world = makeWorld({ growth: 0 });
  let top = 900;
  for (const radius of [32, 27, 20]) {
    top -= radius;
    ball(world, 400, top, radius);
    top -= 0.8 * radius;
  }
  run(world, 3);
  expect(world.balls.bonds).toHaveLength(2);
  const [base] = world.balls.list;
  const mouse = hand(world);
  mouse.move(base!.x, base!.y, 0);
  expect(mouse.press()).toBe(true);
  for (const x of [700, 400, 700, 400]) mouse.move(x, base!.y, 0.5);
  expect(world.balls.bonds).toHaveLength(2);
});

describe('a hand reaching for a snowman', () => {
  for (const seconds of [0.1, 0.3, 0.8]) {
    for (const from of [
      { x: 250, y: -20 },
      { x: 250, y: -150 },
      { x: 0, y: -250 },
    ]) {
      it(`leaves it whole, coming from (${from.x}, ${from.y}) in ${seconds} s`, () => {
        for (const index of [0, 1, 2]) {
          const world = standing(550, 3);
          const { x, y } = world.balls.list[index]!;
          const mouse = hand(world);
          mouse.move(x + from.x, y + from.y, 0);
          run(world, 0.3);
          mouse.move(x, y, seconds);
          expect(mouse.press()).toBe(true);
          run(world, 0.5);
          expect(world.balls.bonds).toHaveLength(2);
        }
      });
    }
  }
});

describe('a hard ball thrown at a sleeping snowman', () => {
  for (const pace of [900, 1500]) {
    it(`wakes it instead of shattering on a wall of it (${pace} px/s)`, () => {
      const world = standing(550, 3);
      const middle = world.balls.list[1]!;
      expect(middle.asleep).toBe(true);
      const { x } = middle;
      ball(world, x - 60, middle.y - 2, 10, pace, 0);
      let moved = 0;
      for (let step = 0; step < 30; step++) {
        world.step();
        moved = Math.max(moved, Math.abs(middle.x - x));
      }
      expect(moved).toBeGreaterThan(1);
    });
  }
});
