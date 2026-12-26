/** Heaps, leaning balls and tipped stacks must all come to rest (architecture, sections 4.3, 4.6 and 4.7). */
import { describe, expect, it } from 'vitest';
import { createBond } from '../../src/physics/bonds';
import { Joints } from '../../src/physics/joints';
import { fallAsleep, findSupport } from '../../src/physics/rest';
import { STEP } from '../../src/model';
import type { SettledBall } from '../../src/physics/ball';
import type { Contact } from '../../src/physics/solver';
import { makeWorld, run } from '../helpers';
import { ball } from './scenes';

describe('a heap of balls in a corner', () => {
  // Heaps that went on trembling, joints forming and breaking, before wedged pairs had to wait longer.
  for (const seed of [3, 8, 16]) {
    it(`is asleep half a minute after the last ball (heap ${seed})`, { timeout: 30_000 }, () => {
      let state = seed * 97; // the generator the heaps were found with
      const next = () => (state = (state * 16807) % 2147483647) / 2147483647;
      const world = makeWorld({ growth: 0 });
      for (let i = 0; i < 12; i++) {
        ball(world, 15 + next() * 95, 850 - next() * 200, 7 + next() * 9);
        run(world, 0.4);
      }
      run(world, 30);
      expect(world.balls.list.filter((one) => !one.asleep)).toHaveLength(0);
    });
  }
});

describe('a bouncy ball under heavy gravity', () => {
  for (const gravity of [2, 3]) {
    it(`stops hopping (gravity ${gravity})`, () => {
      const world = makeWorld({ growth: 0, bounce: 0.9, toughness: 5, gravity });
      const one = ball(world, 100, 700, 14);
      run(world, 30);
      expect(one.asleep).toBe(true);
    });
  }
});

describe('two balls crushed at once', () => {
  it('are not frozen together as they go', () => {
    for (let wait = 5; wait < 16; wait++) {
      const world = makeWorld({ growth: 0, stickiness: 0 });
      ball(world, 200, 885, 14);
      ball(world, 200, 885 - 24, 10);
      // A card comes down over both, and they begin to stick just before they give way.
      const card = { id: 1, x: 0, y: 600, width: 400, height: 300, radius: 0, active: true };
      world.setSurfaces([{ ...card, kind: 'solid' }]);
      run(world, wait * STEP);
      world.setSettings({ ...world.settings, stickiness: 1 });
      run(world, 1);
      expect(world.balls.list).toHaveLength(0);
      expect(world.balls.bonds).toHaveLength(0);
    }
  });
});

describe('a still ball that only leans on another', () => {
  it('falls asleep with the group that stands on something', () => {
    const world = makeWorld({ growth: 0 });
    const standing = ball(world, 100, 886, 14) as SettledBall;
    const leaning = ball(world, 127, 880, 14) as SettledBall;
    standing.support = 0;
    standing.calmFor = leaning.calmFor = 1;
    fallAsleep([standing, leaning], [{ upper: leaning, lower: standing }], world.scene);
    expect(leaning.asleep).toBe(true);
    expect(leaning.support).toBe(0);
  });

  it('stays awake when nothing in the group stands on anything', () => {
    const world = makeWorld({ growth: 0 });
    const first = ball(world, 100, 200, 14) as SettledBall;
    const second = ball(world, 127, 200, 14) as SettledBall;
    first.calmFor = second.calmFor = 1;
    fallAsleep([first, second], [{ upper: first, lower: second }], world.scene);
    expect(first.asleep || second.asleep).toBe(false);
  });
});

describe('a joint tipped right over', () => {
  it('lets go when only what was its upper ball rests on something', () => {
    const world = makeWorld({ growth: 0 });
    const upper = ball(world, 130, 886, 10);
    const lower = ball(world, 100, 880, 14);
    upper.support = 0;
    const bonds = [createBond(upper, lower)];
    const joints = new Joints();
    for (let step = 0; step < 12; step++) joints.drop(bonds, 1 / 60);
    expect(bonds).toHaveLength(0);
  });
});

it('a ball cradled between two steep sides of a groove rests on them, and on one side alone does not', () => {
  const world = makeWorld({ growth: 0 });
  const one = ball(world, 100, 880, 14);
  const side = (normalX: number) =>
    ({ a: one, b: null, normalX, normalY: -0.4, gap: 0, surfaceId: 0 }) as unknown as Contact;
  findSupport([one], [side(0.9)], 1, []);
  expect(one.support).toBe(-1);
  findSupport([one], [side(0.9), side(-0.9)], 2, []);
  expect(one.support).toBe(0);
});

it('a ball that has long stayed against one steep side of snow is wedged there, and one that just came is not', () => {
  const world = makeWorld({ growth: 0 });
  const one = ball(world, 100, 880, 14) as SettledBall;
  const side = { a: one, b: null, normalX: 0.95, normalY: -0.31, gap: 0, surfaceId: 0, soft: true };
  const contacts = [side as unknown as Contact];
  one.calmFor = 1;
  findSupport([one], contacts, 1, []);
  expect(one.support).toBe(-1);
  one.calmFor = 3;
  findSupport([one], contacts, 1, []);
  expect(one.support).toBe(0);
});
