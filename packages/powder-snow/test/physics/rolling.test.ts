/** A free ball rolling on lying snow: what it picks up slows it, its track is even and it stays on the snow. */
import { describe, expect, it } from 'vitest';
import { GRAVITY, type Ball } from '../../src/model';
import { findContacts } from '../../src/physics/collide';
import { topAt } from '../../src/snow/field';
import type { Contact } from '../../src/physics/solver';
import { makeWorld, run } from '../helpers';
import { ball, GROUND, laySnow, surface } from './scenes';

const loose = () => 0;
const pressed = (all: number) => all;

/** A ball rolling without slip to the right over snow of an even depth on the ground. */
function rolling(radius: number, speed: number, depth: number, firm: (depth: number) => number = loose) {
  const world = makeWorld({ growth: 0 });
  laySnow(world, 0, () => depth, firm);
  // A loose column holds a ball 1 px plus 4 % of its radius below the top.
  const sink = firm === loose ? Math.min(depth, 1 + 0.04 * radius) : 0;
  const one = ball(world, 40, GROUND - depth + sink - radius, radius, speed);
  one.spin = speed / radius;
  return { world, one };
}

const energy = ({ mass, inertia, vx, vy, spin }: Ball) =>
  0.5 * mass * (vx * vx + vy * vy) + 0.5 * inertia * spin * spin;

describe('a ball rolling freely', () => {
  it.each([
    [10, 600, loose],
    [24, 600, loose],
    [10, 600, pressed],
    [14, 200, loose],
  ])('of radius %i from %i px/s never gains energy', (radius, speed, firm) => {
    const { world, one } = rolling(radius, speed, 14, firm);
    const launched = energy(one);
    for (let step = 0; step < 240; step++) {
      const before = { energy: energy(one), mass: one.mass, y: one.y };
      world.step();
      // What it gains or loses, its height included: dropping into its own groove is paid for by gravity.
      const gained = energy(one) - before.energy + before.mass * GRAVITY * (before.y - one.y);
      // Half a percent of the launch covers the solver's own rounding.
      expect(gained).toBeLessThan(0.005 * launched);
    }
  });

  it('thrown along pressed snow, gathers it and comes to rest within a few box widths', () => {
    const { world, one } = rolling(10, 600, 14, pressed);
    run(world, 20);
    expect(one.radius).toBeGreaterThan(12);
    expect(one.x - 40).toBeGreaterThan(300);
    expect(one.x - 40).toBeLessThan(900);
  });

  it('of a setting that keeps next to nothing, barely grows', () => {
    const world = makeWorld({ pickup: 0.02 });
    laySnow(world, 0, () => 14, loose);
    const one = ball(world, 40, GROUND - 14 + 1.4 - 10, 10, 600);
    one.spin = 600 / 10;
    run(world, 20);
    expect(one.radius).toBeLessThan(11);
  });

  it('grows fastest running downhill, without hopping', () => {
    const world = makeWorld({ growth: 0 });
    const slope = Math.tan((25 * Math.PI) / 180);
    const depthAt = (x: number) => 14 + slope * Math.max(0, 800 - x);
    laySnow(world, 0, depthAt, loose);
    const one = ball(world, 100, GROUND - depthAt(100) - 10 * Math.hypot(1, slope) + 1, 10, 60);
    const before = one.area;
    let steps = 0;
    let airborne = 0;
    for (; one.x < 700 && steps < 600; steps++) {
      world.step();
      if (one.support < 0) airborne++;
    }
    expect(one.area).toBeGreaterThan(3 * before);
    expect(airborne / steps).toBeLessThan(0.1);
  });

  it('rolls on over soft hills rather than stopping in the first hollow', () => {
    const world = makeWorld({ growth: 0 });
    laySnow(world, 0, (x) => 20 + 8 * Math.sin(x / 23) + 4 * Math.sin(x / 9.7), loose);
    const one = ball(world, 100, GROUND - 45, 14, 300);
    one.spin = 300 / 14;
    run(world, 5);
    expect(one.x).toBeGreaterThan(200);
  });

  it('flicked up off the snow flies as high as it would through empty air', () => {
    const { world, one } = rolling(14, 0, 14);
    run(world, 1);
    const from = one.y;
    Object.assign(one, { vx: 300, vy: -500, asleep: false, calmFor: 0 });
    let top = from;
    for (let step = 0; step < 90; step++) {
      world.step();
      top = Math.min(top, one.y);
    }
    expect(from - top).toBeGreaterThan((0.9 * 500 * 500) / (2 * GRAVITY));
  });

  it.each([200, 400, 600, 900])('at %i px/s leaves an even track', (speed) => {
    const { world, one } = rolling(14, speed, 14);
    // Driven at an even speed, so that only the way the snow is taken can make the track uneven.
    while (one.x < 900) {
      one.vx = speed;
      one.spin = speed / one.radius;
      world.step();
    }
    const track = [...surface(world, 0).field!.depth].slice(100, 250);
    const steps = track.slice(1).map((depth, i) => Math.abs(depth - track[i]!));
    expect(Math.max(...steps)).toBeLessThan(1);
  });

  it.each([
    [14, 260, {}],
    [20, 400, {}],
    [14, 260, { compaction: 1 }],
  ])('of radius %i from %i px/s runs on the floor of its own track (%o)', (radius, speed, changes) => {
    const world = makeWorld({ growth: 0, ...changes });
    laySnow(world, 0, () => 20, loose);
    const one = ball(world, 100, GROUND - 20 + 1 - radius, radius, speed);
    one.spin = speed / radius;
    run(world, 0.4);
    while (Math.abs(one.vx) > 60) {
      world.step();
      const underside = one.y + one.radius;
      // Before, the floor lay 3.3 px lower from just behind the ball on, as if it rolled along a ledge.
      for (const behind of [0.5, 1, 1.5]) {
        expect(Math.abs(topAt(surface(world, 0), one.x - behind * one.radius) - underside)).toBeLessThan(2);
      }
    }
  });

  for (const depth of [2, 14]) {
    for (const radius of [10, 24]) {
      it(`of radius ${radius} stays on ${depth} px of loose snow, however fast`, () => {
        for (const speed of [400, 800, 1200]) {
          const { world, one } = rolling(radius, speed, depth);
          let airborne = 0;
          run(world, 0.05);
          for (let step = 0; step < 60; step++) {
            world.step();
            if (one.support < 0) airborne++;
          }
          expect(airborne).toBeLessThanOrEqual(3); // a twentieth
        }
      });
    }
  }

  it('meets flat snow at one point, not also at the ends of the columns beside it', () => {
    const { world, one } = rolling(10, 0, 14);
    const found: Contact[] = [];
    for (let offset = 0; offset < 3; offset += 0.5) {
      one.x = 600 + offset;
      const count = findContacts([one], world.scene, world.settings, found);
      expect(count).toBe(1);
      expect(found[0]!.normalX).toBeCloseTo(0, 5);
    }
  });
});
