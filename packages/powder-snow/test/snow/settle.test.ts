import { describe, expect, it } from 'vitest';
import type { Settings, Surface } from '../../src/model';
import { creep, slide } from '../../src/snow/settle';
import { markChanged } from '../../src/snow/field';
import { area, box, collector, cover, depthAt, ground, settings, sharpestCrest, steepestStep } from './surfaces';

/** A second of sliding: the world calls it every second step. */
function slideFor(surface: Surface, seconds: number, changes?: Partial<Settings>) {
  const fallen = collector();
  for (let call = 0; call < seconds * 30; call++) slide(surface, settings(changes), fallen.spill);
  return fallen;
}

/** A thin tall column of loose snow, far steeper than anything that could stand. */
function tower(surface: Surface, column: number, height: number): void {
  for (let across = 0; across < 3; across++) surface.field!.depth[column + across] = height;
  markChanged(surface.field!);
}

describe('sliding', () => {
  it('turns a tower into a round mound within a second, losing nothing', () => {
    const surface = ground();
    tower(surface, 200, 120);
    const before = area(surface);
    slideFor(surface, 1);
    expect(area(surface)).toBeCloseTo(before, 6);
    expect(steepestStep(surface)).toBeLessThan(3);
    expect(sharpestCrest(surface)).toBeLessThanOrEqual(1);
  });

  it('comes to rest', () => {
    const surface = ground();
    tower(surface, 200, 120);
    slideFor(surface, 20);
    expect(surface.field!.awake).toBe(false);
    const version = surface.field!.version;
    slideFor(surface, 1);
    expect(surface.field!.version).toBe(version);
  });

  it('leaves dry snow flatter than wet snow', () => {
    const dry = ground();
    const wet = ground();
    tower(dry, 200, 80);
    tower(wet, 200, 80);
    slideFor(dry, 10, { steepness: 0.4 });
    slideFor(wet, 10, { steepness: 2.2 });
    expect(Math.max(...wet.field!.depth)).toBeGreaterThan(Math.max(...dry.field!.depth) * 1.5);
  });

  it('keeps the walls of a pressed track', () => {
    const surface = ground();
    const field = surface.field!;
    field.depth.fill(14);
    field.firm.fill(14);
    for (let column = 200; column < 210; column++) field.depth[column] = field.firm[column] = 8;
    markChanged(field);
    slideFor(surface, 2);
    expect(field.depth[199]! - field.depth[200]!).toBe(6);
  });

  it('drops snow that overhangs an end of an element, keeping the books straight', () => {
    const surface = box();
    cover(surface, 100);
    const before = area(surface);
    const fallen = slideFor(surface, 5);
    expect(fallen.total()).toBeGreaterThan(100);
    expect(area(surface) + fallen.total()).toBeCloseTo(before, 6);
    expect(fallen.drops.every((drop) => (drop.x < 320 ? drop.vx < 0 : drop.x > 976 && drop.vx > 0))).toBe(true);
    expect(depthAt(surface, 648)).toBeCloseTo(100, 3);
  });

  it('keeps snow on the ground, which has walls', () => {
    const surface = ground();
    cover(surface, 40);
    expect(slideFor(surface, 2).total()).toBe(0);
  });

  it('never pushes snow above the ceiling a ball sets', () => {
    const surface = ground();
    surface.field!.ceiling.fill(10);
    tower(surface, 200, 60);
    surface.field!.ceiling.fill(Infinity, 200, 203);
    slideFor(surface, 2);
    surface.field!.depth.forEach((depth, column) => {
      if (column < 200 || column > 202) expect(depth).toBeLessThanOrEqual(10 + 1e-9);
    });
  });
});

describe('creep', () => {
  it('smooths a small bump away but keeps a broad hill', () => {
    const surface = ground();
    const depth = surface.field!.depth;
    depth.forEach((_, column) => (depth[column] = 30 + 20 * Math.sin(column / 40)));
    depth[100] = depth[100]! + 3;
    const hill = depth[63]!;
    const before = area(surface);
    for (let call = 0; call < 40; call++) creep(surface, 0.5);
    expect(area(surface)).toBeCloseTo(before, 6);
    expect(depth[100]! - (depth[97]! + depth[103]!) / 2).toBeLessThan(0.5);
    expect(Math.abs(depth[63]! - hill)).toBeLessThan(1);
  });

  it('stays stable over a long step', () => {
    const surface = ground();
    tower(surface, 200, 60);
    creep(surface, 60);
    expect(Math.min(...surface.field!.depth)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...surface.field!.depth)).toBeLessThanOrEqual(60);
  });
});

describe('the end of an element with a ball on it', () => {
  it('sheds no more snow than lies on the ball', () => {
    const surface = box();
    const { field } = surface;
    const end = field!.columns - 1;
    for (let column = end - 6; column <= end; column++) {
      field!.depth[column] = 2;
      field!.ceiling[column] = 1;
      field!.roof[column] = 60;
    }
    markChanged(field!);
    const before = area(surface);
    const fallen = slideFor(surface, 1);
    expect(fallen.total()).toBeGreaterThan(0);
    expect(Math.min(...field!.depth)).toBeGreaterThanOrEqual(0);
    expect(area(surface) + fallen.total()).toBeCloseTo(before, 6);
  });
});
