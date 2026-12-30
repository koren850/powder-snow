import { describe, expect, it } from 'vitest';
import { isHollow } from '../../src/geometry';
import { CELL } from '../../src/model';
import { addSnow, takeAbove, takeNear } from '../../src/snow/add-and-take';
import { supportAt } from '../../src/snow/around-balls';
import { createField, columnAt, ownHeights, shift, topAt, trim } from '../../src/snow/field';
import { layoutField } from '../../src/snow/resize';
import { area, box, cover, depthAt, sharpestCrest, steepestStep } from './surfaces';

describe('a field', () => {
  it('has a column per 3 px, reaching 6 px past each end and following the corners', () => {
    const surface = box();
    const field = surface.field!;
    expect(field.start).toBe(-6);
    expect(field.columns).toBe(Math.ceil(668 / CELL));
    expect(columnAt(surface, 320 - 6)).toBe(0);
    expect(columnAt(surface, 320 - 7)).toBe(-1);
    expect(columnAt(surface, 320 + 656 + 7)).toBe(-1);
    expect(field.base[0]).toBe(20);
    expect(field.base[columnAt(surface, 648)]).toBe(0);
  });

  it('is never left with less than nothing by a rounding error', () => {
    const field = box().field!;
    field.depth[100] = -1e-19;
    trim(field, 100);
    expect(field.depth[100]).toBe(0);
    expect(field.firm[100]).toBe(0);
  });

  it('puts the snow top above the element', () => {
    const surface = box();
    cover(surface, 24);
    expect(topAt(surface, 648)).toBe(376);
    expect(topAt(surface, 100)).toBe(Infinity);
  });

  it('lets a ball sink into loose snow only as far as asked', () => {
    const surface = box();
    cover(surface, 24);
    const column = columnAt(surface, 648);
    expect(supportAt(surface, column, 1.5)).toBe(377.5);
    surface.field!.firm[column] = 24;
    expect(supportAt(surface, column, 1.5)).toBe(376);
    surface.field!.firm[column] = 23;
    expect(supportAt(surface, column, 1.5)).toBe(377);
  });

  it('gives a ball nothing to rest on past an end, not even on snow that hangs there', () => {
    const surface = box();
    expect(supportAt(surface, 0, 1.5)).toBe(Infinity);
    surface.field!.depth[0] = 2;
    expect(supportAt(surface, 0, 1.5)).toBe(Infinity);
  });
});

describe('adding snow', () => {
  it('lays a round soft heap holding exactly the area given', () => {
    const surface = box();
    expect(addSnow(surface, 648, 900, 6)).toBeCloseTo(0, 9);
    expect(area(surface)).toBeCloseTo(900, 8);
    expect(depthAt(surface, 648)).toBeGreaterThan(depthAt(surface, 670));
    expect(steepestStep(surface)).toBeLessThan(2.7);
    expect(sharpestCrest(surface)).toBeLessThan(1);
  });

  it('lays snow that has been handled denser: the same area in half the height, and loose', () => {
    const [light, dense] = [box(), box()];
    addSnow(light, 600, 600, 40);
    expect(addSnow(dense, 600, 600, 40, true)).toBe(0);
    expect(area(dense)).toBeCloseTo(600, 6);
    expect(depthAt(dense, 600)).toBeCloseTo(depthAt(light, 600) / 2, 6);
    expect(Math.max(...dense.field!.firm)).toBe(0); // so that it slides as other snow does
    const column = columnAt(dense, 600);
    shift(dense.field!, column, column + 1, 2);
    expect(dense.field!.firm[column + 1]).toBe(0);
  });

  it('returns what would land outside the field', () => {
    const surface = box();
    expect(addSnow(surface, 100, 50, 6)).toBe(50);
    expect(area(surface)).toBe(0);
  });

  it('never fills above the ceiling a ball sets, and returns the rest', () => {
    const surface = box();
    surface.field!.ceiling.fill(2);
    const left = addSnow(surface, 648, 900, 6);
    expect(Math.max(...surface.field!.depth)).toBeLessThanOrEqual(2);
    expect(left).toBeGreaterThan(0);
    expect(area(surface) + left).toBeCloseTo(900, 8);
  });
});

describe('taking snow', () => {
  it('cuts a column down to a height and presses the rest', () => {
    const surface = box();
    cover(surface, 24);
    const column = columnAt(surface, 648);
    expect(takeAbove(surface, column, 390)).toBeCloseTo(14 * CELL, 9);
    expect(surface.field!.depth[column]).toBe(10);
    expect(surface.field!.firm[column]).toBe(10);
    expect(takeAbove(surface, column, 380)).toBe(0);
  });

  it('scoops no more than asked, deepest in the middle', () => {
    const surface = box();
    cover(surface, 24);
    const before = area(surface);
    const taken = takeNear(surface, 648, 20, 300);
    expect(taken).toBeCloseTo(300, 8);
    expect(before - area(surface)).toBeCloseTo(taken, 8);
    expect(depthAt(surface, 648)).toBeLessThan(depthAt(surface, 664));
  });

  it('cannot take snow that is not there', () => {
    expect(takeNear(box(), 648, 20, 300)).toBe(0);
  });
});

describe('changing the width', () => {
  it.each([200, 500, 657, 1200])('keeps all the snow at %d px', (width) => {
    const surface = box();
    cover(surface, 24);
    addSnow(surface, 500, 1200, 20);
    surface.field!.firm.set(surface.field!.depth.map((depth) => depth / 2));
    surface.field!.bonded.set(surface.field!.depth);
    const before = area(surface);
    const version = surface.field!.version;

    layoutField(surface.field!, width, 20);
    surface.width = width;

    const field = surface.field!;
    expect(area(surface)).toBeCloseTo(before, 6);
    expect(field.columns).toBe(Math.ceil((width + 12) / CELL));
    expect(field.depth.length).toBe(field.columns);
    expect(field.version).toBeGreaterThan(version);
    field.depth.forEach((depth, column) => expect(field.firm[column]).toBeLessThanOrEqual(depth + 1e-9));
    field.depth.forEach((depth, column) => expect(field.bonded[column]).toBeCloseTo(depth, 9));
  });
});

describe('snow round a ball, when the element changes size', () => {
  it.each([400, 600, 640, 700, 900, 1800])('stays as it was at a new width of %i px', (width) => {
    const surface = box();
    const field = surface.field!;
    field.depth.forEach((_, column) => (field.depth[column] = 30 + 10 * Math.sin(column / 9)));
    for (let column = 90; column < 102; column++) {
      field.ceiling[column] = 2;
      field.roof[column] = 28;
      field.depth[column] = 14;
    }
    const [before, all] = [ownHeights(field), area(surface)];
    layoutField(field, width, 20);
    const after = ownHeights(field);
    // All of the snow is kept, so what lies further off is deeper or thinner. Close by it changes little by little.
    expect(area(surface)).toBeCloseTo(all, 6);
    for (let column = 90; column < 102; column++) expect(after[column]).toBeCloseTo(before[column]!, 9);
    for (const column of [89, 102]) expect(Math.abs(after[column]! / before[column]! - 1)).toBeLessThan(0.2);
    expect(Array.from(field.ceiling.slice(90, 102))).toEqual(Array(12).fill(2));
    expect(field.ceiling[89]).toBe(Infinity);
    expect(field.ceiling[102]).toBe(Infinity);
  });

  it('still tells the air between piled balls from snow', () => {
    const surface = box();
    const field = surface.field!;
    field.depth.fill(20);
    field.ceiling[60] = 2;
    field.gap[60] = 12;
    layoutField(field, surface.width + 200, 20);
    expect(isHollow(field, 60)).toBe(true);
    expect(field.gap).toHaveLength(field.columns);
  });

  it('fits a sliver without any balls to its full width', () => {
    const field = createField(0.3, 0);
    field.depth.fill(7.3);
    const all = field.depth.reduce((sum, depth) => sum + depth, 0);
    expect(layoutField(field, 607, 0)).toBeGreaterThan(0);
    expect(field.depth.reduce((sum, depth) => sum + depth, 0)).toBeCloseTo(all, 6);
  });

  it('leaves no bare strip where a full row of balls gets a little more room', () => {
    const surface = box();
    const field = surface.field!;
    field.depth.fill(20);
    field.ceiling.fill(18, 2, field.columns - 2);
    field.roof.fill(40, 2, field.columns - 2);
    layoutField(field, surface.width + 40, 20);
    expect(field.depth.at(-1)).toBeGreaterThan(10);
  });

  it.each([200, 1800])('shares the change where balls leave little room beside them, at %i px', (width) => {
    const surface = box();
    const field = surface.field!;
    field.depth.fill(20);
    field.ceiling.fill(18, 10, 55);
    field.roof.fill(40, 10, 55);
    const all = area(surface);
    const times = layoutField(field, width, 20);
    const mean = all / 3 / field.columns;
    expect(area(surface)).toBeCloseTo(all, 6);
    expect(Math.max(...field.depth)).toBeLessThan(Math.max(20, 1.51 * mean) + 1e-6);
    expect(Math.min(...field.depth)).toBeGreaterThan(mean / 1.51);
    // The balls go up or down with their snow, and are as thick as before.
    expect(field.ceiling[30]).toBeCloseTo(18 * times, 9);
    expect(field.roof[30]! - field.ceiling[30]!).toBeCloseTo(22, 9);
  });
});
