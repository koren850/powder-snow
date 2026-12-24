/** Textbook mechanics, with the snow kept out of the way. */
import { describe, expect, it } from 'vitest';
import { closestOnRounded } from '../../src/geometry';
import { makeWorld, run } from '../helpers';
import { ball, GROUND, laySnow, speed, surface } from './scenes';

const VACUUM = { airDrag: 0, growth: 0 };

describe('free flight', () => {
  it('falls ½gt²', () => {
    const world = makeWorld(VACUUM);
    const falling = ball(world, 100, 50, 14);
    run(world, 0.5);
    expect(falling.y - 50).toBeCloseTo(0.5 * 1500 * 0.25, -1);
    expect(falling.vy).toBeCloseTo(750, 0);
  });

  it('flies in a parabola when thrown', () => {
    const world = makeWorld(VACUUM);
    const thrown = ball(world, 100, 300, 10, 200, -400);
    run(world, 0.5);
    expect(Math.abs(thrown.x - 200)).toBeLessThan(1);
    expect(Math.abs(thrown.y - (300 - 200 + 187.5))).toBeLessThan(3);
  });

  it('keeps the sideways momentum of two balls that collide in the air', () => {
    const world = makeWorld({ ...VACUUM, stickiness: 0, gravity: 0.05 });
    const left = ball(world, 100, 100, 14, 200);
    const right = ball(world, 180, 104, 10, -100);
    const momentum = () => left.mass * left.vx + right.mass * right.vx;
    const before = momentum();
    run(world, 0.5);
    expect(left.vx).toBeLessThan(150);
    expect(momentum() / before).toBeCloseTo(1, 3);
  });
});

describe('on hard ground', () => {
  it('turns sliding into rolling at 5/7 of the speed', () => {
    const world = makeWorld({ ...VACUUM, rollingDrag: 0 });
    const sliding = ball(world, 100, GROUND - 14, 14, 240);
    run(world, 0.8);
    expect((sliding.spin * sliding.radius) / sliding.vx).toBeCloseTo(1, 1);
    expect(Math.abs(sliding.vx - (240 * 5) / 7)).toBeLessThan(8);
  });

  it('gives back the chosen share of speed when it bounces', () => {
    for (const bounce of [0, 0.5, 0.8]) {
      const world = makeWorld({ ...VACUUM, bounce, toughness: 5 });
      const dropped = ball(world, 100, 750, 14);
      let down = 0;
      let up = 0;
      for (let step = 0; step < 60; step++) {
        world.step();
        down = Math.max(down, dropped.vy);
        up = Math.min(up, dropped.vy);
      }
      expect(Math.abs(-up / down - bounce)).toBeLessThan(0.08);
    }
  });
});

describe('on a slope', () => {
  it('speeds up by 5/7 g sin θ', () => {
    const world = makeWorld({ ...VACUUM, rollingDrag: 0, pickup: 0 });
    const slope = 0.2;
    laySnow(world, 0, (x) => 300 - x * slope);
    const rolling = ball(world, 60, GROUND - (300 - 60 * slope) - 14.2, 14);
    run(world, 0.3);
    const before = speed(rolling);
    run(world, 0.4);
    const expected = ((5 / 7) * 1500 * slope) / Math.hypot(1, slope);
    expect(Math.abs((speed(rolling) - before) / 0.4 - expected)).toBeLessThan(0.1 * expected);
  });
});

describe('elements', () => {
  it('never let a ball in, however hard it is thrown', () => {
    const world = makeWorld({ ...VACUUM, toughness: 5, bounce: 0.9 });
    const box = surface(world, 1);
    const shots = [
      ball(world, 100, 450, 8, 3000, 0),
      ball(world, 640, 100, 8, 0, 3000),
      ball(world, 640, 700, 8, 0, -3000),
      ball(world, 1200, 320, 8, -2500, 700),
    ];
    for (let step = 0; step < 90; step++) {
      world.step();
      for (const shot of shots) {
        if (!world.balls.list.some((one) => one === shot)) continue;
        const { distance } = closestOnRounded(box, box.radius, shot.x, shot.y);
        expect(distance).toBeGreaterThan(shot.radius * 0.5);
      }
    }
  });
});

describe('a ball with snow pushed into it', () => {
  it('is eased up at 120 px/s at most, however many sides lift it', () => {
    const world = makeWorld({ ...VACUUM });
    laySnow(world, 0, () => 20);
    const lying = ball(world, 600, GROUND - 20 - 18, 18);
    run(world, 0.5);
    // Firm snow, suddenly 12 px higher and closing in from both sides.
    laySnow(world, 0, (x) => 32 + Math.abs(x - 600));
    let fastest = 0;
    for (let step = 0; step < 30; step++) {
      const { y } = lying;
      world.step();
      fastest = Math.max(fastest, (y - lying.y) * 60);
    }
    expect(fastest).toBeGreaterThan(20);
    expect(fastest).toBeLessThan(121);
  });
});
