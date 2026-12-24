import { describe, expect, it } from 'vitest';
import type { Surface } from '../../src/model';
import { ownHeights } from '../../src/snow/field';
import { plough } from '../../src/snow/plough';
import { slide } from '../../src/snow/settle';
import { area, box, collector, cover, depthAt, ground, settings, sharpestCrest, steepestStep } from './surfaces';

const RADIUS = 9;

/** Sweeps the pointer 6 px above the box, a few px per step, sliding every second step as the world does. */
function pass(surface: Surface, from: number, to: number, spray = 1, y = 394) {
  const fallen = collector();
  const direction = to > from ? 1 : -1;
  let step = 0;
  for (let x = from; (to - x) * direction >= 0; x += 4 * direction) {
    plough(surface, x, y, RADIUS, direction, spray, fallen.spill);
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
    const heap = Math.max(...ownHeights(surface.field!));
    expect(heap).toBeGreaterThan(39);
    expect(heap).toBeLessThan(80);
  });

  it('makes the measured heap: 24 px of snow becomes about 39 px after a short push', () => {
    const surface = deepBox();
    pass(surface, 400, 430);
    expect(Math.abs(Math.max(...ownHeights(surface.field!)) - 39)).toBeLessThan(5);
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
    // No further than the pointer can carry it: after that the surplus runs back into the track.
    for (let x = 340; x <= 460; x += 3) plough(surface, x, 397, RADIUS, 1, 0, collector().spill);
    for (let x = 360; x < 440; x += 3) expect(depthAt(surface, x)).toBeLessThan(5);
  });

  it('does nothing above the snow or inside the element', () => {
    const surface = deepBox();
    const { spill } = collector();
    expect(plough(surface, 600, 340, RADIUS, 1, 1, spill)).toBe(0);
    expect(plough(surface, 600, 450, RADIUS, 1, 1, spill)).toBe(0);
    expect(plough(surface, 600, 394, 0, 1, 1, spill)).toBe(0);
  });
});

describe('the bank in front of the pointer', () => {
  /** Depths from the front of a disc at `x` onwards, a column at a time. */
  const ahead = (surface: Surface, x: number) =>
    Array.from({ length: 60 }, (_, index) => depthAt(surface, x + RADIUS + 3 * index + 1.5));

  it('is highest near the pointer and falls to the snow ahead', () => {
    const surface = deepBox();
    pass(surface, 400, 500, 0);
    const depths = ahead(surface, 500);
    const crest = depths.indexOf(Math.max(...depths));
    expect(crest * 3).toBeLessThanOrEqual(36); // as far as the snow leans back from the pointer
    for (let index = crest + 1; index < depths.length; index++)
      expect(depths[index]!).toBeLessThan(depths[index - 1]! + 0.5);
  });

  it('leaves snow far ahead of a short push alone', () => {
    const surface = ground();
    cover(surface, 40);
    pass(surface, 300, 350, 0, 897);
    for (let x = 590; x < 900; x += 3) expect(depthAt(surface, x)).toBeCloseTo(40, 0);
  });

  it('keeps the furrow for as far as the pointer can carry the snow', () => {
    const surface = ground();
    cover(surface, 40);
    pass(surface, 100, 300, 0, 897);
    for (let x = 140; x < 280; x += 3) expect(depthAt(surface, x)).toBeLessThan(5);
  });

  it('banks up broadly against the side of the page, not in a needle', () => {
    const surface = ground();
    cover(surface, 60);
    const fallen = collector();
    for (let x = 900; x <= 1299; x += 3) plough(surface, x, 870, RADIUS, 1, 0, fallen.spill);
    expect(Math.max(...ownHeights(surface.field!))).toBeLessThan(220);
    expect(fallen.total()).toBeLessThan(100);
  });

  it('parts to both sides under a stab straight down', () => {
    const surface = deepBox();
    plough(surface, 600, 394, RADIUS, 0, 0, collector().spill);
    expect(depthAt(surface, 576)).toBeGreaterThan(24);
    expect(depthAt(surface, 624)).toBeGreaterThan(24);
  });

  it.each([
    [100, 0.01],
    [500, 0.15],
    [2000, 0.28],
  ])('throws more the faster it goes: at %i px/s about %f of the snow it meets', (speed, share) => {
    const fallen = collector();
    const moved = plough(deepBox(), 600, 394, RADIUS, 1, 1, fallen.spill, { speed });
    expect(fallen.total() / moved).toBeCloseTo(share, 2);
  });
});
