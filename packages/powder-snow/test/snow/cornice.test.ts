/** Faces of set snow that break (architecture, section 4.10). */
import { describe, expect, it } from 'vitest';
import { radiusOfPiece } from '../../src/geometry';
import type { SnowField, Spill } from '../../src/model';
import { dropBlock } from '../../src/snow/cornice';
import { flow, substepsFor } from '../../src/snow/flow';
import { slide } from '../../src/snow/settle';
import { markChanged } from '../../src/snow/field';
import { ground, settings } from './surfaces';

interface Piece {
  x: number;
  y: number;
  area: number;
}

/** Set snow 90 px deep that ends in a face leaning back over `columns` columns, and what breaks off in one step. */
function breakFace(columns: number): Piece[] {
  const surface = ground();
  const field = surface.field!;
  field.hold = 40;
  for (let column = 0; column < 200; column++) {
    field.depth[column] = 90 * Math.min(1, (200 - column) / columns);
    field.bonded[column] = field.depth[column]!;
  }
  markChanged(field);
  const lumps: Piece[] = [];
  const spill: Spill = (x, y, area, _vx, lump) => void (lump && lumps.push({ x, y, area }));
  for (let step = 0; step < 12 && lumps.length === 0; step++) slide(surface, settings({ cling: 1 }), spill, 0.5);
  return lumps;
}

describe('a face of set snow that gives way', () => {
  it('breaks once, however many columns it leans back over', () => {
    const lumps = breakFace(8);
    const area = lumps.reduce((sum, lump) => sum + lump.area, 0);
    expect(area).toBeGreaterThan(80);
    // A third of its height off three columns, tapering inwards: 0.35 x 90 px x 2 columns of 3 px.
    expect(area).toBeLessThan(200);
  });

  it('drops lumps that lie clear of each other', () => {
    const surface = ground();
    surface.field!.depth.fill(250, 0, 200);
    const lumps: Piece[] = [];
    dropBlock(surface, 199, 200, 0.7, (x, y, area) => void lumps.push({ x, y, area }));
    expect(lumps.length).toBeGreaterThan(1);
    lumps.forEach((lump, i) => {
      for (const other of lumps.slice(i + 1)) {
        const apart = Math.hypot(lump.x - other.x, lump.y - other.y);
        expect(apart).toBeGreaterThan(0.95 * (radiusOfPiece(lump.area) + radiusOfPiece(other.area)));
      }
    });
  });
});

it('slides a field the same way whatever wider field was stepped before it', () => {
  const { count, seconds } = substepsFor(settings(), 1 / 60);
  const runSlides = (field: SnowField) => {
    for (let substep = 0; substep < count; substep++) flow(field, settings().steepness, seconds);
  };
  const run = (before: boolean) => {
    const wide = ground();
    wide.field!.depth.fill(150, 0, 299);
    const narrow = ground();
    const field = narrow.field!;
    field.columns = 299; // ends where the wide one has its cliff
    field.depth.fill(20, 297, 299);
    for (let step = 0; step < 30; step++) {
      if (before) runSlides(wide.field!);
      runSlides(field);
    }
    return [...field.depth];
  };
  const alone = run(false);
  expect(run(true)).toEqual(alone);
});
