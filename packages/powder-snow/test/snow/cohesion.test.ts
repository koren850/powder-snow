import { describe, expect, it } from 'vitest';
import { heightOf } from '../../src/geometry';
import { CELL, GRAIN, type Settings } from '../../src/model';
import { PRESETS } from '../../src/settings/presets';
import { breakLip } from '../../src/snow/cornice';
import { markChanged } from '../../src/snow/field';
import type { World } from '../../src/world';
import { makeWorld, run, totalSnow } from '../helpers';

const STILL: Partial<Settings> = { amount: 0, growth: 0, wind: 0, storm: 0, gustiness: 0, drift: 0, startDepth: 0 };

/** A block of set snow on the ground with a freshly cut face at each side; returns the steepest angle of one. */
function cutBlock(world: World, height: number): () => number {
  const field = world.scene.surfaces[0]!.field!;
  for (let column = 50; column < 150; column++) {
    field.depth[column] = height;
    field.bonded[column] = height;
  }
  world.ledger.created += 100 * height * CELL;
  markChanged(field);
  return () => {
    let steepest = 0;
    for (let column = 120; column < 190; column++) {
      steepest = Math.max(steepest, Math.abs(heightOf(field, column) - heightOf(field, column + 1)) / CELL);
    }
    return (Math.atan(steepest) * 180) / Math.PI;
  };
}

/** Deepest snow on an element `width` px wide after 20 minutes of snowfall. */
function cap(changes: Partial<Settings>, width: number): number {
  const world = makeWorld({ ...changes, ...STILL, growth: 2 });
  const spec = { id: 1, x: 320, y: 400, width, height: 60, radius: Math.min(width / 2, 16), active: true };
  world.setSurfaces([{ ...spec, kind: 'surface' }]);
  world.pile(20);
  run(world, 5);
  const field = world.scene.surfaces[1]!.field!;
  return Math.max(...Array.from(field.depth, (_, column) => heightOf(field, column)));
}

describe('frozen snow', () => {
  it('holds a low cut face upright, and lets a tall one slump', () => {
    const low = makeWorld({ ...PRESETS['wet-snow'], ...STILL });
    const lowFace = cutBlock(low, 30);
    run(low, 5);
    expect(lowFace()).toBeGreaterThan(75);
    expect(low.resting).toBe(true);

    const tall = makeWorld({ ...PRESETS['wet-snow'], ...STILL });
    const tallFace = cutBlock(tall, 120);
    run(tall, 5);
    expect(tallFace()).toBeLessThan(60);
    expect(totalSnow(tall)).toBeCloseTo(tall.ledger.created - tall.ledger.lost, 0);
  });

  it('is loose grains without cling', () => {
    const world = makeWorld({ ...STILL });
    const face = cutBlock(world, 30);
    run(world, 1);
    expect(face()).toBeLessThan(40);
  });

  it('wears a loaf about as deep as a narrow element is wide', () => {
    expect(cap(PRESETS.realistic, 24)).toBeGreaterThanOrEqual(20);
    expect(cap(PRESETS.realistic, 48)).toBeGreaterThanOrEqual(40);
    expect(cap({ ...PRESETS.realistic, cling: 0 }, 48)).toBeLessThan(cap(PRESETS.realistic, 48) / 2);
  });

  it('rounds a narrow loaf into a dome, not a point', () => {
    const world = makeWorld({ ...PRESETS.realistic, ...STILL, growth: 2 });
    const spec = { id: 1, x: 320, y: 400, width: 48, height: 60, radius: 16, active: true };
    world.setSurfaces([{ ...spec, kind: 'surface' }]);
    const field = world.scene.surfaces[1]!.field!;
    const capAt = (x: number) => field.cap[Math.floor((x - field.start) / CELL)]!;

    // A quarter of the way in, the loaf is all but full: a pointed one is at three quarters there.
    expect(capAt(12)).toBeGreaterThan(0.9 * capAt(24));
  });

  it('leaves a round shoulder where a lip broke off, not a ledge', () => {
    const world = makeWorld({ ...STILL, cling: 1 });
    const box = world.scene.surfaces[1]!;
    const field = box.field!;
    field.depth.fill(60);
    field.bonded.fill(60);
    let lumps = 0;
    breakLip(box, 0, -1, 0.9, (_x, _y, area) => (lumps += area));

    expect(lumps).toBeGreaterThan(80);
    // The straight break rises 3.2 px a column; a ledge at its upper end would be a far taller step.
    const steps = Array.from({ length: 40 }, (_, column) => field.depth[column + 1]! - field.depth[column]!);
    expect(Math.max(...steps)).toBeLessThan(5);
  });

  it('drops an overloaded lip as lumps, and loses none of it', () => {
    const world = makeWorld({ ...STILL, cling: 1, growth: 40 });
    let largest = 0;
    for (let step = 0; step < 60 * 120; step++) {
      world.step();
      const { grains } = world;
      for (let i = 0; i < grains.count; i++) {
        if (grains.kind[i] === GRAIN.lump) largest = Math.max(largest, grains.area[i]!);
      }
    }
    expect(largest).toBeGreaterThanOrEqual(80);
    expect(totalSnow(world)).toBeCloseTo(world.ledger.created - world.ledger.lost, 0);
  });

  it('freezes again before an idle page stops', () => {
    const world = makeWorld({ ...STILL, cling: 1 });
    cutBlock(world, 30);
    run(world, 0.1);
    expect(world.resting).toBe(false);
    run(world, 10);
    expect(world.resting).toBe(true);
  });
});
