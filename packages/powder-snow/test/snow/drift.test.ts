import { describe, expect, it } from 'vitest';
import type { Air, Settings, Surface } from '../../src/model';
import { drift } from '../../src/snow/drift';
import { creep, slide } from '../../src/snow/settle';
import { area, box, collector, cover, depthAt, ground, settings, steepestStep } from './surfaces';

const DT = 1 / 30;

const steady = (speed: number): Air => ({ speedAt: () => speed });

/** Drift as the world runs it: with sliding every time and creep twice a second. */
function blow(surface: Surface, seconds: number, air: Air, changes?: Partial<Settings>) {
  const fallen = collector();
  for (let call = 0; call < seconds / DT; call++) {
    slide(surface, settings(changes), fallen.spill);
    drift(surface, DT, air, settings(changes), fallen.spill);
    if (call % 15 === 0) creep(surface, 0.5);
  }
  return fallen;
}

/** Where the middle of the snow above `floor` is. */
function centreAbove(surface: Surface, floor: number): number {
  let weighted = 0;
  let total = 0;
  surface.field!.depth.forEach((depth, column) => {
    const extra = Math.max(0, depth - floor);
    weighted += extra * column * 3;
    total += extra;
  });
  return weighted / total;
}

function moundOnGround(): Surface {
  const surface = ground();
  const depth = surface.field!.depth;
  depth.forEach((_, column) => (depth[column] = 10 + 30 * Math.exp(-(((column - 150) / 20) ** 2))));
  return surface;
}

describe('lying snow in the wind', () => {
  it('stays put in a breeze of 40', () => {
    const surface = moundOnGround();
    const before = Float64Array.from(surface.field!.depth);
    for (let call = 0; call < 60 / DT; call++) drift(surface, DT, steady(40), settings(), collector().spill);
    surface.field!.depth.forEach((depth, column) => expect(Math.abs(depth - before[column]!)).toBeLessThan(0.5));
  });

  it('stays flat on the ground through a minute of gale', () => {
    const surface = ground();
    surface.field!.depth.fill(20);
    const before = area(surface);
    blow(surface, 60, steady(300));
    expect(steepestStep(surface)).toBeLessThan(0.5);
    expect(area(surface)).toBeCloseTo(before, 5);
  });

  it.each([1, -1])('carries a mound downwind (direction %d)', (direction) => {
    const surface = moundOnGround();
    const start = centreAbove(surface, 15);
    const before = area(surface);
    blow(surface, 20, steady(220 * direction));
    expect((centreAbove(surface, 15) - start) * direction).toBeGreaterThan(10);
    expect(area(surface)).toBeCloseTo(before, 5);
  });

  it('piles up in shelter', () => {
    const surface = ground();
    surface.field!.depth.fill(20);
    const sheltered: Air = { speedAt: (x) => (x > 600 && x < 750 ? 90 : 220) };
    blow(surface, 20, sheltered);
    expect(depthAt(surface, 630)).toBeGreaterThan(24);
  });

  it('leaves an element as crumbs off the downwind end, losing nothing', () => {
    const surface = box();
    cover(surface, 20);
    const before = area(surface);
    const fallen = blow(surface, 30, steady(300));
    expect(fallen.total()).toBeGreaterThan(before / 4);
    expect(area(surface) + fallen.total()).toBeCloseTo(before, 5);
    expect(fallen.drops.filter((drop) => drop.x > 976).length).toBeGreaterThan(0);
    expect(Math.min(...surface.field!.depth)).toBeGreaterThanOrEqual(0);
  });

  it('conserves snow when the time step changes while snow is in the air', () => {
    const surface = ground();
    surface.field!.depth.fill(20);
    const before = area(surface);
    drift(surface, 1 / 30, steady(300), settings(), collector().spill);
    drift(surface, 1 / 10, steady(-300), settings(), collector().spill);
    drift(surface, 1 / 60, steady(0), settings(), collector().spill);
    expect(area(surface)).toBeCloseTo(before, 6);
  });

  it('lifts pressed snow far more slowly than loose snow', () => {
    const loose = ground();
    const firm = ground();
    loose.field!.depth.fill(20);
    firm.field!.depth.fill(20);
    firm.field!.firm.fill(20);
    drift(loose, DT, steady(300), settings(), collector().spill);
    drift(firm, DT, steady(300), settings(), collector().spill);
    expect(20 - firm.field!.depth[0]!).toBeLessThan((20 - loose.field!.depth[0]!) / 4);
  });

  it('settles nothing on the columns under a ball', () => {
    const surface = ground();
    surface.field!.depth.fill(20);
    surface.field!.ceiling.fill(30, 200, 240);
    const slowDownThere: Air = { speedAt: (x) => (x > 600 && x < 720 ? 60 : 250) };
    // Drift alone: sliding may still move snow under a ball, up to its ceiling.
    for (let call = 0; call < 5 / DT; call++) drift(surface, DT, slowDownThere, settings(), collector().spill);
    for (let column = 200; column < 240; column++) expect(surface.field!.depth[column]).toBeLessThan(20.5);
  });

  it('settles nothing where the capacity is 0', () => {
    const surface = ground();
    surface.field!.depth.fill(20, 0, 200);
    surface.field!.cap.fill(40).fill(0, 200, 240);
    // The wind drops there, so without the limit this is where all of the snow would go.
    const lull: Air = { speedAt: (x) => (x > 600 && x < 720 ? 0 : 250) };
    for (let call = 0; call < 5 / DT; call++) drift(surface, DT, lull, settings(), collector().spill);
    expect(Math.max(...surface.field!.depth.subarray(200, 240))).toBe(0);
  });

  it('is left alone when the drift setting is 0', () => {
    const surface = moundOnGround();
    const before = Float64Array.from(surface.field!.depth);
    drift(surface, DT, steady(300), settings({ drift: 0 }), collector().spill);
    expect(surface.field!.depth).toEqual(before);
  });
});
