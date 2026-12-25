import { describe, expect, it } from 'vitest';
import { createRandom } from '../../../src/math';
import type { Scene, Settings, Surface } from '../../../src/model';
import { createFlakes, stepFlakes } from '../../../src/physics/air/flakes';
import { addSnow } from '../../../src/snow/add-and-take';
import { topAt } from '../../../src/snow/field';
import { LONG } from '../../helpers';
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

  it('fall at 17 to 30 px/s through the air', () => {
    const speeds = alive(sky({ gustiness: 0 }, 2).flakes, 'vy');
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

  it('vanish on an element, but for the smallest, which fall behind it and come out below', () => {
    const { flakes, blow } = sky({ amount: 5 }, 0, [solid(-20, 450, VIEW.width + 40, 50)]);
    // Those that started below the top keep falling; after a minute none of them are left.
    blow(60);
    let below = 0;
    for (let i = 0; i < flakes.count; i++) {
      const [y, size] = [flakes.y[i]!, flakes.size[i]!];
      if (y >= 450) expect(size).toBeLessThan(1.37);
      if (Math.abs(y - 475) < 24) expect(flakes.hidden[i]).toBe(1);
      if (y > 501) {
        below++;
        expect(flakes.hidden[i]).toBe(0);
      }
    }
    const perMillion = below / ((VIEW.width * 400) / 1e6) / 5;
    expect(perMillion).toBeGreaterThan(30);
  });

  it('stay hidden behind an element whose top has been scrolled out of view', () => {
    const { flakes, blow } = sky({ amount: 5 }, 0, [solid(-20, -60, VIEW.width + 40, 400)]);
    blow(20);
    let behind = 0;
    for (let i = 0; i < flakes.count; i++) {
      if (flakes.y[i]! > 330 || flakes.fullSize[i]! >= 1.36) continue;
      behind++;
      expect(flakes.hidden[i]).toBe(1);
    }
    expect(behind).toBeGreaterThan(20);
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
        const inside =
          !flakes.hidden[i] && x > 340 && x < 950 && flakes.y[i]! > topAt(lying, x) + 1 && flakes.y[i]! < 500;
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
    it(`stay evenly spread after three minutes of ${weather}`, LONG, () => {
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
        if (flakes.hidden[i]) continue;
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

  /** How far a pass of the hand moved each flake near its way, and how fast each then went, against a sky left alone. */
  function swiped(speed: number) {
    const still = sky({ amount: 10 }, 3);
    const stirred = sky({ amount: 10 }, 3);
    const { flakes } = stirred;
    const near = Array.from({ length: flakes.count }, (_, i) => i).filter(
      (i) => Math.abs(flakes.y[i]! - 300) < 50 && flakes.x[i]! > 350 && flakes.x[i]! < 850,
    );
    const both = (seconds: number) => [still, stirred].forEach(({ blow }) => blow(seconds));
    const apart = (i: number, a: 'x' | 'vx', b: 'y' | 'vy') =>
      Math.hypot(flakes[a][i]! - still.flakes[a][i]!, flakes[b][i]! - still.flakes[b][i]!);
    let fastest = 0;
    for (let x = 200; x < 1000; x += speed * STEP) {
      stirred.wind.stir(x, 300, speed);
      both(STEP);
      for (const i of near) fastest = Math.max(fastest, Math.hypot(flakes.vx[i]!, flakes.vy[i]!));
    }
    both(0.6);
    const late = near.map((i) => apart(i, 'vx', 'vy')).sort((a, b) => a - b);
    both(1);
    const moved = near.map((i) => apart(i, 'x', 'y')).sort((a, b) => a - b);
    return { fastest, late: late[Math.floor(near.length / 2)]!, moved: moved[Math.floor(near.length / 2)]! };
  }

  it.each([400, 700])('are stirred and not blown away by a hand passing at %d px/s', (speed) => {
    const { fastest, late, moved } = swiped(speed);
    expect(moved).toBeGreaterThan(8);
    expect(moved).toBeLessThan(40);
    expect(fastest).toBeLessThan(80);
    expect(late).toBeLessThan(3);
  });

  it('wander in still air, together with their neighbours', () => {
    const { flakes, blow } = sky({ amount: 6 }, 5);
    const paths = Array.from({ length: flakes.count }, () => [] as [number, number][]);
    for (let tenth = 0; tenth < 120; tenth++) {
      blow(0.1);
      paths.forEach((path, i) => path.push([flakes.x[i]!, flakes.y[i]!]));
    }
    const strays = paths
      .filter((path) => path.every(([x, y], k) => k === 0 || Math.hypot(x - path[k - 1]![0], y - path[k - 1]![1]) < 20))
      .map((path) => {
        const [[x, y], [endX, endY]] = [path[0]!, path[path.length - 1]!];
        const length = Math.hypot(endX - x, endY - y);
        return Math.max(...path.map(([a, b]) => Math.abs((endX - x) * (b - y) - (endY - y) * (a - x)) / length));
      })
      .sort((a, b) => a - b);
    const middle = strays[Math.floor(strays.length / 2)]!;
    expect(middle).toBeGreaterThan(3);
    expect(middle).toBeLessThan(12);
  });

  it('thicken into a storm and thin out after it, with no step that shows', () => {
    const flakes = createFlakes(3000);
    const wind = windWith({});
    const random = createRandom(1);
    const empty = { surfaces: [], width: VIEW.width, height: VIEW.height };
    const go = (changes: Partial<Settings>, seconds: number) => {
      let largest = 0;
      let strongest = 0;
      for (let step = 0; step < seconds / STEP; step++) {
        const [count, average] = [flakes.count, wind.average];
        wind.step(STEP, settings(changes), [], []);
        stepFlakes(flakes, STEP, VIEW, wind, empty, settings(changes), random);
        if (count > 0) largest = Math.max(largest, Math.abs(flakes.count - count) / count);
        strongest = Math.max(strongest, Math.abs(wind.average - average));
      }
      return { largest, strongest };
    };
    go({}, 5);
    const on = go({ storm: 1 }, 2.5);
    expect(on.largest).toBeLessThan(0.05);
    expect(on.strongest).toBeLessThan(10);
    expect(wind.average).toBe(250);
    expect(flakes.count).toBe(761);
    for (let i = 0; i < flakes.count; i++) expect(flakes.size[i]).toBeGreaterThan(0.99 * flakes.fullSize[i]!);
    const off = go({}, 60);
    expect(off.largest).toBeLessThan(0.05);
    expect(off.strongest).toBeLessThan(10);
    expect(wind.average).toBe(0);
    expect(flakes.count).toBe(152);
  });
});
