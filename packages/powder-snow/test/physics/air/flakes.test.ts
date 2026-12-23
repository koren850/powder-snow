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
      wind.step(STEP, settings(changes), view, surfaces, []);
      stepFlakes(flakes, STEP, view, wind, scene, settings(changes), random);
    }
  };
  blow(seconds);
  return { flakes, blow };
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

  it('take up a new wind with a 0.4 s time constant', () => {
    const flakes = createFlakes(3000);
    const random = createRandom(1);
    const empty = { surfaces: [], width: VIEW.width, height: VIEW.height };
    const still = windWith({});
    stepFlakes(flakes, STEP, VIEW, still, empty, settings(), random);
    const gale = windWith({ wind: 200, gustiness: 0 });
    for (let step = 0; step < 24; step++) stepFlakes(flakes, STEP, VIEW, gale, empty, settings(), random);
    expect(mean(alive(flakes, 'vx'))).toBeGreaterThan(115);
    expect(mean(alive(flakes, 'vx'))).toBeLessThan(140);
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
});
