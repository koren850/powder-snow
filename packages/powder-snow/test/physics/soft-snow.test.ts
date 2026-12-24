/** Balls on lying snow: they neither sink nor climb, and they grow as they roll (architecture, section 4.4). */
import { describe, expect, it } from 'vitest';
import type { Ball } from '../../src/model';
import { sinkOf } from '../../src/physics/shape';
import { totalArea } from '../../src/snow/field';
import type { World } from '../../src/world';
import { hand, makeWorld, run, totalSnow } from '../helpers';
import { ball, GROUND, laySnow, speed, surface } from './scenes';

const STILL = { growth: 0 };
const loose = () => 0;

/** A ball lying on a ground slope that rises to the right, settled for a moment. */
function onSlope(degrees: number, firmShare: number): { world: World; rider: Ball; slope: number } {
  const world = makeWorld(STILL);
  const slope = Math.tan((degrees * Math.PI) / 180);
  laySnow(
    world,
    0,
    (x) => 20 + Math.min(x, 700) * slope,
    (depth) => depth * firmShare,
  );
  const x = 200;
  const rider = ball(world, x, GROUND - 20 - x * slope - 14 * Math.hypot(1, slope), 14);
  return { world, rider, slope };
}

describe('a ball nudged uphill', () => {
  for (const degrees of [5, 20, 40]) {
    for (const firmShare of [1, 0]) {
      it(`rises no higher than its speed pays for (${degrees}°, firm ${firmShare})`, () => {
        for (const nudge of [30, 80, 200]) {
          const { world, rider } = onSlope(degrees, firmShare);
          const startY = rider.y;
          rider.vx = nudge;
          rider.spin = nudge / rider.radius;
          let highest = startY;
          for (let step = 0; step < 90; step++) {
            world.step();
            highest = Math.min(highest, rider.y);
          }
          expect(startY - highest).toBeLessThanOrEqual((0.7 * nudge * nudge) / 1500 + 1);
          if (degrees >= 20) expect(rider.y).toBeGreaterThan(startY);
        }
      });
    }
  }

  it('does not creep up a slope after a gentle push with the pointer', () => {
    const { world, rider } = onSlope(12, 1);
    run(world, 1);
    const startX = rider.x;
    const mouse = hand(world);
    mouse.move(rider.x - 30, rider.y, 0);
    mouse.move(rider.x - 12, rider.y, 0.3);
    mouse.move(rider.x - 80, rider.y - 80, 0.1);
    run(world, 0.5);
    const afterwards = rider.x;
    run(world, 1);
    expect(rider.x).toBeLessThanOrEqual(afterwards);
    expect(rider.x).toBeLessThan(startX + 15);
  });
});

describe('a ball in deep snow', () => {
  it('does not sink further than a little way, however long it lies or hard it lands', () => {
    for (const height of [0, 100]) {
      const world = makeWorld(STILL);
      laySnow(world, 1, () => 40, loose);
      const resting = ball(world, 640, 400 - 40 - 14 - height, 14);
      run(world, 3);
      const sunk = resting.y + resting.radius - 360;
      expect(sunk).toBeGreaterThan(0);
      expect(sunk).toBeLessThan(height === 0 ? 5 : 9);
      const settled = resting.y;
      run(world, 30);
      expect(Math.abs(resting.y - settled)).toBeLessThan(0.5);
    }
  });

  it('lies still on sloping snow without digging itself down', () => {
    const { world, rider, slope } = onSlope(6, 0);
    run(world, 2);
    const { x, y } = rider;
    const under = () => GROUND - 20 - rider.x * slope;
    run(world, 30);
    expect(Math.hypot(rider.x - x, rider.y - y)).toBeLessThan(0.5);
    expect(under() - rider.y).toBeGreaterThan(rider.radius * 0.6);
  });

  it('keeps resting while the snow keeps falling', () => {
    const world = makeWorld();
    world.pile(1);
    world.addBall(640, 1, 14, 0, 0);
    run(world, 2);
    const resting = world.balls.list[0]!;
    const { x, y } = resting;
    run(world, 120);
    expect(Math.hypot(resting.x - x, resting.y - y)).toBeLessThan(1);
  });
});

describe('a rolling ball', () => {
  /** Rolls a ball over 12 px of loose snow on the ground. */
  function roll(changes = {}) {
    const world = makeWorld({ ...STILL, ...changes });
    laySnow(world, 0, () => 12, loose);
    const rolling = ball(world, 100, GROUND - 12 - 12.5, 14, 200);
    rolling.spin = 200 / 14;
    return { world, rolling };
  }

  it('grows, and leaves no loose snow inside itself', () => {
    const { world, rolling } = roll();
    const ground = surface(world, 0).field!;
    const startArea = rolling.area;
    for (let step = 0; step < 300; step++) {
      world.step();
      for (let column = 0; column < ground.columns; column++) {
        const across = -6 + (column + 0.5) * 3 - rolling.x;
        if (Math.abs(across) >= rolling.radius) continue;
        const excess = ground.depth[column]! - ground.ceiling[column]!;
        // Only the band a ball is still pressing into may reach into it.
        expect(excess).toBeLessThanOrEqual(sinkOf(rolling.radius) + 0.5);
      }
    }
    expect(rolling.x).toBeGreaterThan(200);
    expect(rolling.area).toBeGreaterThan(startArea * 1.07);
  });

  it('rolls about four seconds from 200 px/s and never gains speed or height', () => {
    // Pressed snow, so that nothing is picked up and only rolling resistance slows it.
    const { world, rolling } = roll();
    laySnow(world, 0, () => 12);
    let last = speed(rolling);
    let seconds = 0;
    while (speed(rolling) > 5 && seconds < 10) {
      world.step();
      seconds += 1 / 60;
      expect(speed(rolling)).toBeLessThan(last + 3);
      // Its underside never comes up out of the 12 px of snow it started in.
      expect(rolling.y + rolling.radius).toBeGreaterThan(GROUND - 12 - 1);
      last = speed(rolling);
    }
    expect(seconds).toBeGreaterThan(2.5);
    expect(seconds).toBeLessThan(6);
  });

  it('slows sooner in loose snow, which it has to press and collect', () => {
    const { world, rolling } = roll();
    let distance = rolling.x;
    run(world, 6);
    distance = rolling.x - distance;
    expect(speed(rolling)).toBeLessThan(5);
    expect(distance).toBeGreaterThan(100);
    expect(distance).toBeLessThan(400);
  });

  it('keeps all the snow', () => {
    const { world } = roll();
    run(world, 6);
    // Crumbs are stored in single precision, hence the whole px².
    expect(Math.abs(totalSnow(world) - (world.ledger.created - world.ledger.lost))).toBeLessThan(1);
    expect(totalArea(surface(world, 0).field!)).toBeGreaterThan(0);
  });

  it('ploughs into a loose heap instead of running up it', () => {
    const world = makeWorld(STILL);
    laySnow(world, 0, (x) => (x > 300 && x < 340 ? 20 : 0), loose);
    const rolling = ball(world, 240, GROUND - 14, 14, 250);
    rolling.spin = 250 / 14;
    let highest = rolling.y;
    for (let step = 0; step < 120; step++) {
      world.step();
      highest = Math.min(highest, rolling.y - (rolling.radius - 14));
    }
    expect(GROUND - 14 - highest).toBeLessThan(5);
  });
});

describe('a ball landing on loose snow', () => {
  it('sinks into a hollow with a rim and stays there, though the snow does not compact', () => {
    const world = makeWorld(STILL);
    laySnow(world, 0, () => 40, loose);
    const landing = ball(world, 600, GROUND - 40 - 20 - 40, 20);
    run(world, 2);
    const depths = surface(world, 0).field!.depth;
    const at = (x: number) => depths[Math.floor(x / 3)]!;
    expect(at(600)).toBeLessThan(35);
    expect(at(600)).toBeGreaterThan(25);
    expect(at(565)).toBeGreaterThan(41);
    expect(at(635)).toBeGreaterThan(41);
    expect(landing.asleep).toBe(true);
    expect(totalSnow(world)).toBeCloseTo(world.ledger.created - world.ledger.lost, 3);
  });

  // Where in a substep it arrives must not matter: some landings used to press the snow firm first, and left no mark.
  it('leaves a hollow from whatever height it falls', () => {
    const left = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60].map((drop) => {
      const world = makeWorld(STILL);
      laySnow(world, 0, () => 24, loose);
      ball(world, 600, GROUND - 24 - 18 - drop, 18);
      run(world, 1.5);
      return surface(world, 0).field!.depth[200]!;
    });
    expect(Math.max(...left)).toBeLessThan(21.5); // lying there, it would leave 22.3
    expect(left.at(-1)).toBeLessThan(17);
  });
});

it('sheds no stream of specks from a ball that lies at the end of an element in a storm', () => {
  const world = makeWorld({ storm: 1, amount: 1, startDepth: 20, toughness: 5, maxBalls: 60 });
  for (let i = 0; i < 60; i++) world.addBall(40 + (i % 30) * 42, i < 30 ? 0 : 1, 6 + (i % 7), 0, 0);
  let most = 0;
  for (let step = 0; step < 60; step++) {
    world.step();
    most = Math.max(most, world.grains.count);
  }
  expect(most).toBeLessThan(40); // it was over 200
});
