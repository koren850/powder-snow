import { describe, expect, it } from 'vitest';
import { createRandom } from '../../../src/math';
import type { Scene, Settings, Surface } from '../../../src/model';
import { createFlakes, stepFlakes } from '../../../src/physics/air/flakes';
import { addSnow, topAt } from '../../../src/snow/field';
import { box, settings, solid, VIEW, windWith } from './scene';

const STEP = 1 / 60;

/** Flakes in a sky that has been falling for `seconds`. */
function sky(changes: Partial<Settings> = {}, seconds = 0, surfaces: Surface[] = []) {
  const flakes = createFlakes(3000);
  const wind = windWith(changes);
  const random = createRandom(1);
  const scene: Scene = { surfaces, width: VIEW.width, height: VIEW.height };
  const blow = (duration: number, view = VIEW) => {
    for (let step = 0; step < Math.max(1, Math.round(duration / STEP)); step++) {
      wind.step(STEP, settings(changes), surfaces, []);
      stepFlakes(flakes, STEP, view, wind, scene, settings(changes), random);
    }
  };
  blow(seconds);
  return { flakes, wind, blow };
}

const alive = (flakes: ReturnType<typeof createFlakes>, key: 'x' | 'y' | 'vx' | 'vy') =>
  Array.from(flakes[key].subarray(0, flakes.count));

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

describe('flakes', () => {
  it('number 130 per million px², five times that in a full storm', () => {
    expect(sky().flakes.count).toBe(152);
    expect(sky({ storm: 1 }).flakes.count).toBe(761);
    expect(sky({ amount: 0 }).flakes.count).toBe(0);
    expect(sky({ amount: 10, storm: 1 }).flakes.count).toBe(3000);
  });

  it('fall at 17 to 30 px/s', () => {
    const speeds = alive(sky({}, 2).flakes, 'vy');
    expect(Math.min(...speeds)).toBeGreaterThanOrEqual(16.9);
    expect(Math.min(...speeds)).toBeLessThan(19);
    expect(Math.max(...speeds)).toBeGreaterThan(28);
    expect(Math.max(...speeds)).toBeLessThanOrEqual(30.3);
  });

  it('drift gently sideways, between -4 and 8 px/s', () => {
    const speeds = alive(sky({}, 10).flakes, 'vx');
    expect(Math.min(...speeds)).toBeGreaterThanOrEqual(-4);
    expect(Math.max(...speeds)).toBeLessThanOrEqual(8);
    expect(Math.max(...speeds) - Math.min(...speeds)).toBeGreaterThan(7);
  });

  // A real flake answers the air in about 0.1 s: its fall speed over g.
  it('take up a new wind within a quarter of a second, the small and far ones less of it', () => {
    const flakes = createFlakes(3000);
    const random = createRandom(1);
    const empty = { surfaces: [], width: VIEW.width, height: VIEW.height };
    stepFlakes(flakes, STEP, VIEW, windWith({}), empty, settings(), random);
    const gale = windWith({ wind: 200, gustiness: 0 });
    for (let step = 0; step < 15; step++) stepFlakes(flakes, STEP, VIEW, gale, empty, settings(), random);
    const speeds = alive(flakes, 'vx');
    const bySize = (low: number, high: number) =>
      mean(speeds.filter((_, i) => flakes.size[i]! >= low && flakes.size[i]! < high));
    expect(bySize(2, 3)).toBeGreaterThan(160);
    expect(bySize(2, 3)).toBeLessThan(200);
    expect(bySize(0, 1.2) / bySize(2, 3)).toBeGreaterThan(0.7);
    expect(bySize(0, 1.2) / bySize(2, 3)).toBeLessThan(0.85);
  });

  it('stay in the view in a gale and while the page scrolls', () => {
    const { flakes, blow } = sky({ wind: 300 }, 20);
    blow(1, { ...VIEW, y: 4000 });
    for (const x of alive(flakes, 'x')) expect(x >= -9 && x <= VIEW.width + 9).toBe(true);
    for (const y of alive(flakes, 'y')) expect(y >= 3991 && y <= 4000 + VIEW.height + 9).toBe(true);
    const upperHalf = alive(flakes, 'y').filter((y) => y < 4000 + VIEW.height / 2).length;
    expect(upperHalf / flakes.count).toBeGreaterThan(0.35);
    expect(upperHalf / flakes.count).toBeLessThan(0.65);
  });

  it('vanish on an element instead of falling through it', () => {
    const { flakes, blow } = sky({ amount: 5 }, 0, [solid(-20, 450, VIEW.width + 40, 50)]);
    const above = () => alive(flakes, 'y').filter((y) => y < 450).length;
    // Those that started below the top keep falling; after a minute none are left and none have come through.
    blow(60);
    expect(above()).toBe(flakes.count);
  });

  it('vanish on top of lying snow', () => {
    const lying = box();
    addSnow(lying, 650, 3000, 100);
    const { flakes, blow } = sky({ amount: 10 }, 0, [lying]);
    blow(30);
    for (let step = 0; step < 60; step++) {
      blow(STEP);
      for (let i = 0; i < flakes.count; i++) {
        const x = flakes.x[i]!;
        const inside = x > 340 && x < 950 && flakes.y[i]! > topAt(lying, x) + 1 && flakes.y[i]! < 500;
        expect(inside).toBe(false);
      }
    }
  });

  /** How many flakes each 100 px column holds, as shares of an even number. */
  const columns = (x: number[]) => {
    const counts = new Array<number>(13).fill(0);
    for (const at of x) counts[Math.min(12, Math.max(0, Math.floor(at / 100)))]!++;
    return counts.map((count) => count / (x.length / 13));
  };

  for (const [weather, changes] of [
    ['a wind of 120', { wind: 120, amount: 6 }],
    ['a storm', { storm: 1, amount: 1.5 }],
  ] as const) {
    it(`stay evenly spread after three minutes of ${weather}`, () => {
      const shares = columns(alive(sky(changes, 180).flakes, 'x'));
      expect(Math.min(...shares)).toBeGreaterThan(0.5);
      expect(Math.max(...shares)).toBeLessThan(1.6);
    });
  }

  it('go round an element in a wind instead of into it, and close in behind it', () => {
    const wall = solid(400, 300, 400, 100);
    const { flakes, blow } = sky({ wind: 100, amount: 10 }, 20, [wall]);
    let inside = 0;
    let behind = 0;
    for (let second = 0; second < 20; second++) {
      blow(1);
      for (let i = 0; i < flakes.count; i++) {
        const [x, y] = [flakes.x[i]!, flakes.y[i]!];
        if (y > 330 && y < 390 && x > 410 && x < 790) inside++;
        if (y > 330 && y < 390 && x > 850 && x < 1230) behind++;
      }
    }
    const even = (20 * flakes.count * 380 * 60) / (VIEW.width * VIEW.height);
    expect(inside / even).toBeLessThan(0.2);
    expect(behind / even).toBeGreaterThan(0.5);
  });

  it('move together with their neighbours in a wind, so that gusts and curls can be seen', () => {
    const { flakes } = sky({ wind: 120, amount: 6 }, 30);
    const slopes = Array.from({ length: flakes.count }, (_, i) => flakes.vy[i]! / flakes.vx[i]!);
    let pairs = 0;
    let apart = 0;
    for (let i = 0; i < flakes.count; i++) {
      for (let j = i + 1; j < flakes.count; j++) {
        if (Math.hypot(flakes.x[i]! - flakes.x[j]!, flakes.y[i]! - flakes.y[j]!) > 40) continue;
        pairs++;
        apart += Math.abs(Math.atan(slopes[i]!) - Math.atan(slopes[j]!));
      }
    }
    // Under 6 degrees between the paths of two flakes side by side.
    expect(apart / pairs).toBeLessThan(0.1);
  });

  it('are swept along by a fast swipe upwards', () => {
    const still = sky({ amount: 6 }, 3);
    const swiped = sky({ amount: 6 }, 3);
    for (let y = 800; y >= 100; y -= 2000 * STEP) {
      swiped.wind.stir(650, y, 0, -2000);
      swiped.blow(STEP);
      still.blow(STEP);
    }
    swiped.blow(1);
    still.blow(1);
    let moved = 0;
    for (let i = 0; i < still.flakes.count; i++) {
      const shift = Math.hypot(swiped.flakes.x[i]! - still.flakes.x[i]!, swiped.flakes.y[i]! - still.flakes.y[i]!);
      if (shift > 15 && shift < 500) moved++;
    }
    expect(moved).toBeGreaterThan(30);
  });
});
