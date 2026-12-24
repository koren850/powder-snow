/** Blowing snow as it is seen. */
import { describe, expect, it } from 'vitest';
import type { Settings } from '../../../src/model';
import { topAt } from '../../../src/snow/field';
import type { World } from '../../../src/world';
import { makeWorld, run, totalSnow } from '../../helpers';

function blowing(changes: Partial<Settings> = {}): World {
  const world = makeWorld({ wind: 220, startDepth: 40, ...changes });
  run(world, 5);
  return world;
}

describe('blowing snow', () => {
  it('is many grains, the hopping ones close over the snow', () => {
    const world = blowing();
    const { streaks } = world;
    expect(streaks.count).toBeGreaterThan(100);
    let hopping = 0;
    let near = 0;
    for (let i = 0; i < streaks.count; i++) {
      const home = streaks.home[i];
      if (!home) continue;
      hopping++;
      const height = topAt(home, streaks.x[i]!) - streaks.y[i]!;
      if (height <= 15) near++;
    }
    expect(hopping).toBeGreaterThan(streaks.count / 2);
    expect(near / hopping).toBeGreaterThan(0.9);
  });

  it('runs faster where the gust is stronger', () => {
    const world = blowing();
    const { streaks, wind } = world;
    const pairs: [number, number][] = [];
    for (let sample = 0; sample < 100; sample++) {
      run(world, 0.1);
      for (let i = 0; i < streaks.count; i++) {
        if (streaks.home[i]) pairs.push([wind.speedAt(streaks.x[i]!, streaks.y[i]!), streaks.vx[i]!]);
      }
    }
    expect(correlation(pairs)).toBeGreaterThan(0.4);
  });

  it('leaves the upwind end of the box covered', () => {
    const world = blowing();
    run(world, 55);
    const box = world.scene.surfaces.find((surface) => surface.id === 1)!;
    expect(box.y - topAt(box, box.x + 30)).toBeGreaterThan(10);
  });

  it('keeps the books', () => {
    const world = blowing();
    run(world, 25);
    const { created, lost } = world.ledger;
    expect(Math.abs(totalSnow(world) - (created - lost)) / created).toBeLessThan(1e-6);
  });

  it('dies down with the wind, and then the world rests', () => {
    const world = blowing({ amount: 0, growth: 0 });
    world.setSettings({ ...world.settings, wind: 0 });
    run(world, 2);
    expect(world.streaks.count).toBe(0);
    run(world, 18);
    expect(world.resting).toBe(true);
  });

  it('does not stream off surfaces that have been cleared', () => {
    const world = blowing({ growth: 0 });
    world.clear();
    run(world, 2);
    expect(world.streaks.count).toBe(0);
  });

  it('keeps the books while the page changes under it', () => {
    const world = blowing({ storm: 1 });
    const box = world.scene.surfaces.find((surface) => surface.id === 1)!;
    const spec = { id: box.id, x: box.x, y: box.y, width: box.width, height: box.height, radius: box.radius };
    const changes = [
      () => world.setSurfaces([{ ...spec, width: 400, kind: 'surface', active: true }]),
      () => world.setSurfaces([{ ...spec, kind: 'surface', active: false }]),
      () => world.setSurfaces([{ ...spec, kind: 'surface', active: true }]),
      () => world.setSurfaces([]),
      () => world.clear(),
    ];
    for (const change of changes) {
      change();
      run(world, 3);
      const { created, lost } = world.ledger;
      expect(Math.abs(totalSnow(world) - (created - lost)) / created).toBeLessThan(1e-6);
    }
  });

  it('is not there in still air', () => {
    expect(blowing({ wind: 0 }).streaks.count).toBe(0);
  });

  it('is not there for a visitor who asks for less motion', () => {
    const world = blowing();
    world.reducedMotion = true;
    run(world, 0.1);
    expect(world.streaks.count).toBe(0);
  });

  it('is the same for the same seed', () => {
    const [one, two] = [blowing(), blowing()];
    expect(one.streaks.count).toBe(two.streaks.count);
    expect(one.streaks.x).toEqual(two.streaks.x);
  });
});

function correlation(pairs: readonly [number, number][]): number {
  const mean = (pick: (pair: [number, number]) => number) =>
    pairs.reduce((sum, pair) => sum + pick(pair), 0) / pairs.length;
  const a = mean(([air]) => air);
  const b = mean(([, grain]) => grain);
  const together = mean(([air, grain]) => (air - a) * (grain - b));
  return together / Math.sqrt(mean(([air]) => (air - a) ** 2) * mean(([, grain]) => (grain - b) ** 2));
}
