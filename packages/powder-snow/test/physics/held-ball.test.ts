/** The ball in the hand: quick, never overshooting, and never trembling (architecture, section 4.5). */
import { describe, expect, it } from 'vitest';
import { closestOnRounded } from '../../src/geometry';
import type { Ball } from '../../src/model';
import type { World } from '../../src/world';
import { hand, makeWorld, run, totalSnow } from '../helpers';
import { ball, GROUND, speed, surface } from './scenes';

function take(world: World, held: Ball) {
  const mouse = hand(world);
  mouse.move(held.x, held.y, 0);
  expect(mouse.press()).toBe(true);
  return mouse;
}

/** The fastest the held ball moves, measured over two seconds after it has had one to arrive. */
function tremble(world: World, held: Ball): number {
  run(world, 1);
  let fastest = 0;
  for (let step = 0; step < 120; step++) {
    const { x, y } = held;
    world.step();
    fastest = Math.max(fastest, Math.hypot(held.x - x, held.y - y) * 60);
  }
  return fastest;
}

describe('a held ball pressed into something solid', () => {
  const places = [
    { name: 'the floor', from: [100, 800], to: [100, 1200] },
    { name: 'a wall', from: [100, 800], to: [-300, 800] },
    { name: 'the box', from: [640, 340], to: [640, 450] },
    { name: 'the corner of floor and wall', from: [100, 800], to: [-300, 1200] },
  ];
  for (const { name, from, to } of places) {
    it(`lies quietly against ${name}`, () => {
      const world = makeWorld({ growth: 0 });
      const held = ball(world, from[0]!, from[1]!, 14);
      const mouse = take(world, held);
      mouse.move(to[0]!, to[1]!, 0.3);
      expect(tremble(world, held)).toBeLessThan(3);
      const box = surface(world, 1);
      expect(closestOnRounded(box, 20, held.x, held.y).distance).toBeGreaterThan(13);
      expect(held.x).toBeGreaterThan(13);
      expect(held.y).toBeLessThan(GROUND - 13);
    });
  }

  it('lies quietly against another ball', () => {
    const world = makeWorld({ growth: 0 });
    const lying = ball(world, 100, GROUND - 14, 14);
    const held = ball(world, 100, 700, 14);
    const mouse = take(world, held);
    mouse.move(100, GROUND - 20, 0.6);
    expect(tremble(world, held)).toBeLessThan(3);
    expect(speed(lying)).toBeLessThan(3);
  });

  it('does not shoot off when the pointer comes out again', () => {
    const world = makeWorld({ growth: 0 });
    const held = ball(world, 640, 300, 14);
    const mouse = take(world, held);
    mouse.move(640, 450, 0.3);
    run(world, 1);
    let fastest = 0;
    for (let step = 1; step <= 60; step++) {
      mouse.move(640, 450 - step * 2.5, 1 / 60);
      fastest = Math.max(fastest, speed(held));
    }
    expect(fastest).toBeLessThan(200);
  });
});

describe('a held ball following the pointer', () => {
  // The share of a 100 px jump still to go, as measured on a 28 px and a 40 px ball.
  const measured = [
    { radius: 14, left: [0.59, 0.3, 0.13, 0.01] },
    { radius: 20, left: [0.71, 0.46, 0.26, 0.06] },
  ];
  const times = [0.042, 0.075, 0.108, 0.176];

  for (const { radius, left } of measured) {
    it(`arrives as measured, without overshooting (radius ${radius})`, () => {
      const world = makeWorld({ growth: 0 });
      const held = ball(world, 100, 200, radius);
      const mouse = take(world, held);
      run(world, 0.5);
      const startX = held.x;
      mouse.move(200, 200, 0);
      const path = [1];
      for (let step = 0; step < 60; step++) {
        world.step();
        path.push((startX + 100 - held.x) / 100);
      }
      times.forEach((time, index) => {
        const at = time * 60;
        const low = Math.floor(at);
        const value = path[low]! + (path[low + 1]! - path[low]!) * (at - low);
        expect(Math.abs(value - left[index]!)).toBeLessThan(0.1);
      });
      expect(Math.min(...path)).toBeGreaterThan(-0.001);
    });
  }

  it('is thrown with the speed it has when let go', () => {
    const world = makeWorld({ growth: 0 });
    const held = ball(world, 100, 250, 14);
    const mouse = take(world, held);
    mouse.move(400, 250, 0.5);
    mouse.release();
    expect(held.vx).toBeGreaterThan(450);
    const releasedAt = held.x;
    run(world, 0.3);
    expect(held.x).toBeGreaterThan(releasedAt + 100);
  });

  it('gathers a ball of the measured size from 200 px of snow, and keeps every bit', () => {
    for (const [depth, from, to] of [
      [14, 24, 34],
      [25, 36, 50],
    ] as const) {
      const world = makeWorld({ growth: 0, startDepth: depth });
      const box = surface(world, 1).field!;
      box.cap.fill(60);
      for (let column = 0; column < box.columns; column++) {
        world.ledger.created += (depth - box.depth[column]!) * 3;
        box.depth[column] = depth;
      }
      const mouse = hand(world);
      mouse.move(450, 400 - depth + 3, 0);
      run(world, 0.1);
      mouse.press();
      mouse.move(650, 397, 1);
      const across = 2 * world.balls.list[0]!.radius;
      expect(across).toBeGreaterThan(from);
      expect(across).toBeLessThan(to);
      expect(totalSnow(world)).toBeCloseTo(world.ledger.created - world.ledger.lost, 1);
    }
  });
});
