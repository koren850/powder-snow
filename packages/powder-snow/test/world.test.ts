/** The whole world: it stays sane under any play, repeats exactly, and loses no snow. */
import { describe, expect, it } from 'vitest';
import { createRandom } from '../src/math';
import { STEP, type SurfaceSpec } from '../src/model';
import { SETTINGS } from '../src/settings/definitions';
import { PRESET_NAMES } from '../src/settings/presets';
import { resolveSettings } from '../src/settings/resolve';
import type { World } from '../src/world';
import { hand, makeWorld, run, totalSnow } from './helpers';

const BOX: SurfaceSpec = { id: 1, x: 320, y: 400, width: 656, height: 100, radius: 20, kind: 'surface', active: true };

/** Everything that moves or piles up is a finite number inside the world, and no snow has come or gone unbooked. */
function expectSane(world: World): void {
  const { width, height } = world.scene;
  for (const ball of world.balls.list) {
    for (const value of [ball.x, ball.y, ball.vx, ball.vy, ball.spin, ball.radius]) {
      expect(Number.isFinite(value)).toBe(true);
    }
    expect(ball.x).toBeGreaterThan(-ball.radius);
    expect(ball.x).toBeLessThan(width + ball.radius);
    expect(ball.y).toBeLessThan(height + ball.radius);
  }
  for (const { field } of world.scene.surfaces) {
    if (!field) continue;
    for (const depth of field.depth) expect(depth >= 0 && depth < 2000).toBe(true);
  }
  const booked = world.ledger.created - world.ledger.lost;
  // Crumbs are stored in single precision.
  expect(Math.abs(totalSnow(world) - booked)).toBeLessThan(1 + booked * 1e-5);
}

/** Random presses, sweeps, throws and buttons. */
function play(world: World, seed: number, moves: number): void {
  const random = createRandom(seed);
  const mouse = hand(world);
  for (let move = 0; move < moves; move++) {
    const x = random() * 1300;
    const y = 200 + random() * 700;
    const choice = random();
    if (choice < 0.15) world.addSnowman(x, null, 2 + Math.floor(random() * 2), 0.6 + random());
    else if (choice < 0.3) world.addBall(x, null, 4 + random() * 24, random() * 600 - 300, -random() * 300);
    else if (choice < 0.6) mouse.move(x, y, 0.05 + random() * 0.4);
    else if (world.balls.list.length > 0 && choice < 0.8) {
      const ball = world.balls.list[Math.floor(random() * world.balls.list.length)]!;
      mouse.move(ball.x, ball.y, 0);
      mouse.press();
      mouse.move(x, y, 0.05 + random() * 0.5);
      mouse.release();
    } else {
      mouse.move(x, 395, 0);
      mouse.press();
      mouse.move(x + random() * 300 - 150, 395, 0.6);
      mouse.release();
    }
    run(world, random() * 0.3);
    expectSane(world);
  }
}

describe('random play', () => {
  for (let seed = 1; seed <= 8; seed++) {
    it(`stays finite, in bounds and conserved (seed ${seed})`, () => {
      const world = makeWorld({ startDepth: 12, growth: 20, wind: seed % 2 === 0 ? 200 : 0 });
      play(world, seed, 40);
    });
  }
});

describe('frame rate', () => {
  function after(framesPerSecond: number): string {
    const world = makeWorld({ startDepth: 10, wind: 150, amount: 1, growth: 10 });
    world.addSnowman(640, 1, 3, 1);
    world.addBall(200, 0, 14, 300, -200);
    for (let frame = 0; frame < 4 * framesPerSecond; frame++) world.advance(1 / framesPerSecond);
    const balls = world.balls.list.map((ball) => [ball.x, ball.y, ball.angle]);
    const snow = world.scene.surfaces.map((surface) => Array.from(surface.field!.depth));
    return JSON.stringify([world.age.toFixed(6), balls, snow, Array.from(world.flakes.x.subarray(0, 20))]);
  }

  it('does not change what happens', () => {
    const at60 = after(60);
    expect(after(30)).toBe(at60);
    expect(after(144)).toBe(at60);
  });

  it('draws between steps, and drops what a stall left over', () => {
    const world = makeWorld();
    expect(world.advance(STEP * 1.5)).toBeCloseTo(0.5);
    const age = world.age;
    world.advance(10);
    expect(world.age - age).toBeLessThanOrEqual(8 * STEP + 1e-9);
  });
});

describe('settings', () => {
  const ends: [string, number | boolean][] = [];
  for (const [key, spec] of Object.entries(SETTINGS)) {
    if (spec.type === 'number') ends.push([key, spec.min], [key, spec.max]);
    if (spec.type === 'boolean') ends.push([key, !spec.default]);
  }

  for (const [key, value] of ends) {
    it(`survives ${key} = ${value}`, () => {
      const world = makeWorld({ startDepth: 8, amount: 1, [key]: value });
      world.addSnowman(640, 1, 3, 1);
      world.addBall(200, 0, 12, 200, 0);
      play(world, 3, 4);
    });
  }

  for (const preset of PRESET_NAMES) {
    it(`survives the ${preset} preset`, () => {
      const world = makeWorld(resolveSettings(preset));
      play(world, 5, 10);
    });
  }

  it('can be changed while everything keeps going', () => {
    const world = makeWorld();
    world.addSnowman(640, 1, 3, 1);
    run(world, 2);
    world.setSettings(resolveSettings('wet-snow'));
    run(world, 2);
    expect(world.balls.list).toHaveLength(3);
    expectSane(world);
  });

  it('drops flakes, gusts and spray for a visitor who asks for less motion', () => {
    const world = makeWorld({ amount: 1 });
    run(world, 0.1);
    expect(world.flakes.count).toBeGreaterThan(0);
    world.reducedMotion = true;
    run(world, 0.1);
    expect(world.flakes.count).toBe(0);
    expect(world.settings.spray).toBe(0);
    world.setSettings({ ...world.settings, reducedMotion: 'ignore', spray: 1 });
    run(world, 0.1);
    expect(world.flakes.count).toBeGreaterThan(0);
  });
});

describe('the world', () => {
  it('rests when nothing is going on', () => {
    const world = makeWorld({ growth: 0 });
    world.addSnowman(640, 1, 3, 1);
    expect(world.resting).toBe(false);
    run(world, 5);
    expect(world.resting).toBe(true);
  });

  it('adds side by side when a place is taken, and says when there is no room', () => {
    const world = makeWorld();
    expect(world.addBall(640, 1, 14, 0, 0)).toBe(true);
    expect(world.addBall(640, 1, 14, 0, 0)).toBe(true);
    const [first, second] = world.balls.list;
    expect(Math.abs(first!.x - second!.x)).toBeGreaterThan(27);
    world.resize(20, 900, true);
    expect(world.addBall(10, null, 14, 0, 0)).toBe(false);
  });

  it('piles snow as if time had passed', () => {
    const world = makeWorld();
    world.pile(10);
    const box = world.scene.surfaces[1]!.field!;
    expect(Math.max(...box.depth)).toBeGreaterThan(40);
    expect(world.age).toBeCloseTo(600);
    expectSane(world);
  });

  it('clears away lying snow, balls and crumbs', () => {
    const world = makeWorld();
    world.pile(10);
    world.addSnowman(640, 1, 3, 1);
    world.clear();
    expect(totalSnow(world)).toBe(0);
    expect(world.balls.list).toHaveLength(0);
    expectSane(world);
  });

  it('lets the snow of a removed element fall', () => {
    const world = makeWorld({ startDepth: 20 });
    world.setSurfaces([]);
    expect(world.grains.count).toBeGreaterThan(0);
    expectSane(world);
    run(world, 3);
    expect(world.grains.count).toBe(0);
    expectSane(world);
  });

  it('keeps the snow of a hidden element until it returns', () => {
    const world = makeWorld({ startDepth: 20, growth: 0 });
    const before = totalSnow(world);
    world.setSurfaces([{ ...BOX, width: 0, height: 0, active: false }]);
    run(world, 1);
    world.setSurfaces([BOX]);
    expect(totalSnow(world)).toBeCloseTo(before, 0);
  });

  it('keeps the amount of snow when an element changes width', () => {
    const world = makeWorld({ startDepth: 20, growth: 0 });
    const before = totalSnow(world);
    world.setSurfaces([{ ...BOX, width: 400 }]);
    expect(totalSnow(world)).toBeCloseTo(before, 0);
  });

  it('loses what leaves the bottom when there is no ground', () => {
    const world = makeWorld({ growth: 0 });
    world.resize(1300, 900, false);
    world.setSurfaces([]);
    world.addBall(100, null, 12, 0, 0);
    expect(world.balls.list).toHaveLength(0);
    world.setSurfaces([BOX]);
    world.addBall(640, 1, 12, 0, 0);
    world.setSurfaces([]);
    run(world, 2);
    expect(world.balls.list).toHaveLength(0);
    expectSane(world);
  });
});
