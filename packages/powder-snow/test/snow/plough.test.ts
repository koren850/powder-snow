import { describe, expect, it } from 'vitest';
import type { Surface } from '../../src/model';
import { plough } from '../../src/snow/plough';
import { slide } from '../../src/snow/settle';
import { area, box, collector, cover, depthAt, settings, sharpestCrest, steepestStep } from './surfaces';

const RADIUS = 9;

/** Sweeps the pointer 6 px above the box, a few px per step, sliding every second step as the world does. */
function pass(surface: Surface, from: number, to: number, spray = 1) {
  const fallen = collector();
  const direction = to > from ? 1 : -1;
  let step = 0;
  for (let x = from; (to - x) * direction >= 0; x += 4 * direction) {
    plough(surface, x, 394, RADIUS, direction, spray, fallen.spill);
    if (step++ % 2 === 0) slide(surface, settings(), fallen.spill);
  }
  return fallen;
}

function deepBox(): Surface {
  const surface = box();
  cover(surface, 24);
  return surface;
}

describe('ploughing', () => {
  it('clears down to the box and heaps the snow ahead of the pointer', () => {
    const surface = deepBox();
    pass(surface, 400, 600, 0);
    for (let x = 420; x < 570; x += 6) expect(depthAt(surface, x)).toBeLessThan(2);
    const heap = Math.max(...surface.field!.depth);
    expect(heap).toBeGreaterThan(39);
    expect(heap).toBeLessThan(80);
  });

  it('makes the measured heap: 24 px of snow becomes about 39 px after a short push', () => {
    const surface = deepBox();
    pass(surface, 400, 430);
    expect(Math.abs(Math.max(...surface.field!.depth) - 39)).toBeLessThan(5);
  });

  it('leaves a round heap, not a spike or a pyramid', () => {
    const surface = deepBox();
    pass(surface, 400, 600);
    for (let call = 0; call < 60; call++) slide(surface, settings(), collector().spill);
    expect(sharpestCrest(surface)).toBeLessThanOrEqual(1.2);
    // Only the pressed wall behind the pointer may be steeper than loose snow stands.
    expect(steepestStep(surface)).toBeLessThan(7.6);
  });

  it('loses nothing, heap and crumbs together', () => {
    const surface = deepBox();
    const before = area(surface);
    const fallen = pass(surface, 400, 600);
    expect(fallen.total()).toBeGreaterThan(0);
    expect(area(surface) + fallen.total()).toBeCloseTo(before, 6);
  });

  it('throws snow over the end of the element', () => {
    const surface = deepBox();
    const before = area(surface);
    const fallen = pass(surface, 380, 290, 0);
    expect(fallen.drops.some((drop) => drop.vx < 0)).toBe(true);
    expect(area(surface) + fallen.total()).toBeCloseTo(before, 6);
  });

  it('sends the setting share of the cut snow flying', () => {
    const fallen = collector();
    const moved = plough(deepBox(), 600, 394, RADIUS, 1, 1, fallen.spill);
    expect(fallen.total()).toBeCloseTo(0.15 * moved, 8);
  });

  it('leaves deep snow on an element as bare as shallow snow, not a washboard of its own heap', () => {
    const surface = box();
    cover(surface, 60);
    for (let x = 340; x <= 900; x += 3) plough(surface, x, 397, RADIUS, 1, 0, collector().spill);
    for (let x = 360; x < 870; x += 3) expect(depthAt(surface, x)).toBeLessThan(5);
  });

  it('does nothing above the snow or inside the element', () => {
    const surface = deepBox();
    const { spill } = collector();
    expect(plough(surface, 600, 340, RADIUS, 1, 1, spill)).toBe(0);
    expect(plough(surface, 600, 450, RADIUS, 1, 1, spill)).toBe(0);
    expect(plough(surface, 600, 394, 0, 1, 1, spill)).toBe(0);
  });
});
