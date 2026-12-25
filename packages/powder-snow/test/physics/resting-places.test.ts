/** Balls that come to rest in odd places, and stay there (architecture, sections 4.5 and 4.7). */
import { describe, expect, it } from 'vitest';
import type { SettledBall } from '../../src/physics/ball';
import { makeWorld, run } from '../helpers';
import { ball, GROUND, laySnow } from './scenes';

it.each([31, 41, 49])(
  'a ball %i px wide, stuck in a gap 1 px narrower at the side of the page, falls asleep',
  (wide) => {
    const world = makeWorld({ growth: 0 });
    const gap = wide - 1;
    const box = { id: 1, x: 300, y: 500, width: 1000 - gap, height: 100, radius: 0 };
    world.setSurfaces([{ ...box, kind: 'surface', active: true }]);
    const stuck = ball(world, 1300 - gap / 2, 460, wide / 2);
    run(world, 5);
    expect(stuck.y).toBeLessThan(500);
    expect(stuck.asleep).toBe(true);
    expect(world.resting).toBe(true);
  },
);

describe('a ball fresh from the hand that has stopped on a slope of snow', () => {
  /** A ball let go at rest on a pressed slope that falls 0.35 px per px. */
  function onSlope(changes = {}) {
    const world = makeWorld({ growth: 0, ...changes });
    laySnow(world, 0, (x) => 20 + 0.35 * Math.max(0, 600 - x));
    const one = ball(world, 300, GROUND - 125 - 11.5, 12) as SettledBall;
    one.fresh = true;
    return { world, one };
  }

  it('stays there when a change of settings wakes it', () => {
    const { world, one } = onSlope();
    run(world, 2);
    expect(one.asleep).toBe(true);
    const { x } = one;
    world.balls.wakeAll();
    run(world, 2);
    expect(Math.abs(one.x - x)).toBeLessThan(2);
  });

  it('rolls away when another ball nudges it', () => {
    const { world, one } = onSlope();
    run(world, 2);
    expect(one.asleep).toBe(true);
    const { x } = one;
    ball(world, x - 23, one.y - 6, 9, 80);
    run(world, 2);
    expect(one.x - x).toBeGreaterThan(60);
  });

  it('rolls off where the settings leave nothing to hold it', () => {
    const { world, one } = onSlope({ friction: 0, rollingDrag: 0 });
    run(world, 2);
    expect(one.x).toBeGreaterThan(400);
  });
});
