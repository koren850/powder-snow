import { describe, expect, it } from 'vitest';
import { createRandom } from '../../src/math';
import { CELL, STEP, type Settings, type Surface } from '../../src/model';
import { addSnow } from '../../src/snow/add-and-take';
import { createField, markChanged } from '../../src/snow/field';
import { flow } from '../../src/snow/flow';
import { throwGrains } from '../../src/snow/tumble';
import { slide } from '../../src/snow/settle';
import { area, collector, ground, settings } from './surfaces';

/** Steps as the world does, until the snow sleeps. Returns the seconds that took. */
function untilAsleep(surface: Surface, changes?: Partial<Settings>, each?: (seconds: number) => void): number {
  const { spill } = collector();
  for (let step = 1; step <= 1200; step++) {
    slide(surface, settings(changes), spill, 0.5, step % 2 === 0);
    each?.(step * STEP);
    if (!surface.field!.awake) return step * STEP;
  }
  return Infinity;
}

/** A column of loose snow `width` px wide in the middle of bare ground. */
function column(width: number, height: number): Surface {
  const surface = ground();
  surface.field!.depth.fill(height, 200, 200 + width / CELL);
  markChanged(surface.field!);
  return surface;
}

/** A heap with a round top and flanks at `degrees`, its middle in column 216. */
function heap(height: number, degrees: number): Surface {
  const surface = ground();
  const fall = Math.tan((degrees * Math.PI) / 180) * CELL; // px per column
  const round = fall / 0.1; // columns over which the top turns from level into the flank
  surface.field!.depth.forEach((_, index, depth) => {
    const out = Math.abs(index - 216);
    depth[index] = Math.max(0, height - (out < round ? 0.05 * out * out : fall * (out - round / 2)));
  });
  markChanged(surface.field!);
  return surface;
}

const peak = (surface: Surface) => Math.max(...surface.field!.depth);

/** How much snow has moved between two shapes, px². */
function moved(before: Float64Array, surface: Surface): number {
  return surface.field!.depth.reduce((sum, depth, index) => sum + Math.abs(depth - before[index]!), 0) * (CELL / 2);
}

describe('a slide', () => {
  it.each([
    // 90 % of it is down in half a second; the last grains take their time to stop.
    { width: 60, height: 60, within: 2.5 },
    { width: 30, height: 150, within: 3.5 },
  ])('of a $width x $height px column is over within $within s', ({ width, height, within }) => {
    const surface = column(width, height);
    const before = area(surface);
    expect(untilAsleep(surface)).toBeLessThan(within);
    expect(area(surface)).toBeCloseTo(before, 6);
  });

  it('starts from rest: a top never drops much faster than a stone would', () => {
    const surface = column(30, 150);
    untilAsleep(surface, {}, (seconds) => {
      if (seconds <= 0.15) expect(150 - peak(surface)).toBeLessThan((1490 / 2) * seconds * seconds + 4);
    });
  });

  it('takes two to three times as long on the moon and ends in the same shape', () => {
    const [earth, moon] = [column(30, 150), column(30, 150)];
    const ratio = untilAsleep(moon, { gravity: 0.17 }) / untilAsleep(earth);
    expect(ratio).toBeGreaterThan(1.8);
    expect(ratio).toBeLessThan(3);
    expect(Math.abs(peak(moon) - peak(earth))).toBeLessThan(2);
  });

  it('keeps a symmetric heap symmetric', () => {
    const surface = column(30, 150);
    untilAsleep(surface);
    const depth = surface.field!.depth;
    for (let out = 0; out < 40; out++) expect(Math.abs(depth[199 - out]! - depth[210 + out]!)).toBeLessThan(1);
  });

  it('never lifts the top of a cliff above where it was', () => {
    const surface = ground();
    surface.field!.depth.fill(100, 0, 200);
    markChanged(surface.field!);
    untilAsleep(surface, {}, () => expect(peak(surface)).toBeLessThanOrEqual(100.001));
  });

  it('leaves a face between the angles of starting and stopping hanging', () => {
    const surface = heap(120, 42.5);
    const before = Float64Array.from(surface.field!.depth);
    untilAsleep(surface);
    expect(moved(before, surface)).toBeLessThan(1);
  });

  it('is set off by a lump landing on such a face, and runs down all of it', () => {
    const surface = heap(120, 42.5);
    untilAsleep(surface);
    const x = surface.field!.start + 248 * CELL;
    addSnow(surface, x, 100, 6);
    const loaded = Float64Array.from(surface.field!.depth);
    untilAsleep(surface);
    expect(moved(loaded, surface)).toBeGreaterThan(300);
  });

  it('throws grains off a fast face, keeping the books, but none into a bare track', () => {
    const surface = heap(120, 55);
    const before = area(surface);
    const grains = collector();
    for (let step = 0; step < 30; step++) {
      slide(surface, settings(), grains.spill, 0.5, false);
      throwGrains(surface, settings(), grains.spill);
    }
    expect(grains.drops.length).toBeGreaterThan(3);
    expect(area(surface) + grains.total()).toBeCloseTo(before, 6);
    expect(grains.drops.every((drop) => surface.field!.depth[Math.floor(drop.x / CELL)]! > 0)).toBe(true);
  });

  it('leaves no bite in the slope where the grains came from', () => {
    const surface = heap(120, 55);
    for (let step = 0; step < 30; step++) {
      slide(surface, settings(), () => {}, 0.5, false);
      const before = Float64Array.from(surface.field!.depth);
      throwGrains(surface, settings({ spray: 5 }), () => {});
      surface.field!.depth.forEach((depth, column) => expect(before[column]! - depth).toBeLessThan(3.1));
    }
  });

  it('ends a collapse as a heap of snow, not spread out like a liquid', () => {
    const surface = column(60, 120);
    untilAsleep(surface);
    const depth = surface.field!.depth;
    const top = peak(surface);
    const high = depth.findIndex((value) => value > 0.75 * top);
    const low = depth.findIndex((value) => value > 0.25 * top);
    const degrees = (Math.atan((depth[high]! - depth[low]!) / ((high - low) * CELL)) * 180) / Math.PI;
    expect(degrees).toBeGreaterThan(33);
    expect(degrees).toBeLessThan(42);
  });

  it('throws grains down both sides of a heap, each hopping slower than the slide under it', () => {
    const surface = heap(120, 55);
    const grains = collector();
    for (let step = 0; step < 30; step++) {
      slide(surface, settings(), grains.spill, 0.5, false);
      throwGrains(surface, settings(), grains.spill);
    }
    const speeds = grains.drops.map((drop) => drop.vx);
    expect(speeds.filter((vx) => vx < 0).length).toBeGreaterThan(3);
    expect(speeds.filter((vx) => vx > 0).length).toBeGreaterThan(3);
    // A slide reaches a few hundred px/s; thrown that fast, grains sailed over the heap instead of down it.
    expect(Math.max(...speeds.map(Math.abs))).toBeLessThan(200);
  });

  it('does not set off for ever into next to no room under a ball', () => {
    const { depth, ceiling, roof, ...rest } = ground().field!;
    // A little snow lying on one ball, beside another in snow that is as good as full.
    depth.fill(60, 0, 199);
    [ceiling[199], roof[199], depth[199]] = [20, 60, 20.46];
    depth.fill(28, 200);
    [ceiling[200], roof[200]] = [28.0008, 0];
    const field = { ...rest, depth, ceiling, roof };
    let last = 0;
    for (let substep = 1; substep <= 2000; substep++) if (flow(field, 1, STEP / 4).moved) last = substep;
    expect(last).toBeLessThan(1000);
  });

  it.each([
    [2, 3],
    [18, 0.05],
    [47, 0.05],
  ])('comes to rest on very steep snow, where neighbours could keep each other creeping (heap %i)', (seed, gravity) => {
    const surface = { ...ground(), width: 120, field: createField(120, 0, 0) };
    const random = createRandom(seed);
    const { depth, firm, packed } = surface.field;
    const pressed = random() < 0.5;
    for (let i = 0; i < depth.length; i++) {
      depth[i] = random() * 240 * (random() < 0.3 ? 2 : 1);
      if (pressed && random() < 0.5) firm[i] = depth[i]! * random();
      if (random() < 0.5) packed[i] = depth[i]! * random();
    }
    markChanged(surface.field);
    expect(untilAsleep(surface, { steepness: 4, gravity })).toBeLessThan(20);
  });

  it('throws nothing with spray at 0, as with reduced motion', () => {
    const surface = heap(120, 55);
    const grains = collector();
    for (let step = 0; step < 30; step++) {
      slide(surface, settings(), grains.spill, 0.5, false);
      throwGrains(surface, settings({ spray: 0 }), grains.spill);
    }
    expect(grains.drops).toHaveLength(0);
  });
});
