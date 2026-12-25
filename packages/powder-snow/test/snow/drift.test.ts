import { describe, expect, it } from 'vitest';
import type { Air, Settings, Surface } from '../../src/model';
import { resolveSettings } from '../../src/settings/resolve';
import { drift } from '../../src/snow/drift';
import { ownHeights } from '../../src/snow/field';
import { creep, slide } from '../../src/snow/settle';
import { area, box, collector, cover, depthAt, ground, ledger, settings, steepestStep } from './surfaces';
import { LONG, makeWorld, run, totalSnow } from '../helpers';

const DT = 1 / 30;

/** Air that only something passing by has stirred: on average it is calm, so it brings no snow from upwind. */
const stirred = (speedAt: Air['speedAt']): Air => ({ average: 0, travelled: 0, speedAt });
const steady = (speed: number): Air => stirred(() => speed);
/** A wind over the whole page. */
const windy = (speed: number): Air => ({ ...steady(speed), average: speed });

/** Drift as the world runs it: with sliding every time and creep twice a second. */
function blow(surface: Surface, seconds: number, air: Air, changes?: Partial<Settings>) {
  const fallen = collector();
  for (let call = 0; call < seconds / DT; call++) {
    slide(surface, settings(changes), fallen.spill);
    drift(surface, DT, air, settings(changes), fallen.spill, ledger());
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
    for (let call = 0; call < 60 / DT; call++) drift(surface, DT, steady(40), settings(), collector().spill, ledger());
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
    const sheltered = stirred((x) => (x > 600 && x < 750 ? 90 : 220));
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
    drift(surface, 1 / 30, steady(300), settings(), collector().spill, ledger());
    drift(surface, 1 / 10, steady(-300), settings(), collector().spill, ledger());
    drift(surface, 1 / 60, steady(0), settings(), collector().spill, ledger());
    expect(area(surface)).toBeCloseTo(before, 6);
  });

  it('lifts pressed snow far more slowly than loose snow', () => {
    const loose = ground();
    const firm = ground();
    loose.field!.depth.fill(20);
    firm.field!.depth.fill(20);
    firm.field!.firm.fill(20);
    drift(loose, DT, steady(300), settings(), collector().spill, ledger());
    drift(firm, DT, steady(300), settings(), collector().spill, ledger());
    expect(20 - firm.field!.depth[0]!).toBeLessThan((20 - loose.field!.depth[0]!) / 4);
  });

  it('settles nothing on the columns under a ball', () => {
    const surface = ground();
    surface.field!.depth.fill(20);
    surface.field!.ceiling.fill(30, 200, 240);
    const slowDownThere = stirred((x) => (x > 600 && x < 720 ? 60 : 250));
    // Drift alone: sliding may still move snow under a ball, up to its ceiling.
    for (let call = 0; call < 5 / DT; call++)
      drift(surface, DT, slowDownThere, settings(), collector().spill, ledger());
    for (let column = 200; column < 240; column++) expect(surface.field!.depth[column]).toBeLessThan(20.5);
  });

  it('settles nothing where the capacity is 0', () => {
    const surface = ground();
    surface.field!.depth.fill(20, 0, 200);
    surface.field!.cap.fill(40).fill(0, 200, 240);
    // The wind drops there, so without the limit this is where all of the snow would go.
    const lull = stirred((x) => (x > 600 && x < 720 ? 0 : 250));
    for (let call = 0; call < 5 / DT; call++) drift(surface, DT, lull, settings(), collector().spill, ledger());
    expect(Math.max(...surface.field!.depth.subarray(200, 240))).toBe(0);
  });

  it('is left alone when the drift setting is 0', () => {
    const surface = moundOnGround();
    const before = Float64Array.from(surface.field!.depth);
    drift(surface, DT, steady(300), settings({ drift: 0 }), collector().spill, ledger());
    expect(surface.field!.depth).toEqual(before);
  });
});

describe('a wind that brings snow with it', () => {
  const gale = settings({ wind: 220 });

  function gust(surface: Surface, seconds: number, air: Air) {
    const books = ledger();
    const fallen = collector();
    for (let call = 0; call < seconds / DT; call++) {
      slide(surface, gale, fallen.spill);
      drift(surface, DT, air, gale, fallen.spill, books);
      if (call % 15 === 0) creep(surface, 0.5);
    }
    return { books, fallen };
  }

  it.each([1, -1])('takes nothing from the upwind end of an element (direction %d)', (direction) => {
    const surface = box();
    cover(surface, 20);
    const before = area(surface);
    const { books, fallen } = gust(surface, 30, windy(220 * direction));
    expect(depthAt(surface, direction > 0 ? 344 : 952)).toBeGreaterThan(10);
    expect(books.created).toBeGreaterThan(1000);
    expect(area(surface) + fallen.total()).toBeCloseTo(before + books.created - books.lost, 5);
  });

  it('books what arrives and what goes on', () => {
    const surface = ground();
    surface.field!.depth.fill(20);
    const before = area(surface);
    const { books } = gust(surface, 10, windy(220));
    expect(steepestStep(surface)).toBeLessThan(0.5);
    expect(area(surface)).toBeCloseTo(before, 5);
    expect(books.created).toBeGreaterThan(1000);
    expect(books.lost).toBeCloseTo(books.created, 5);
  });

  it('leaves a crest on a gentle line, not down the face', () => {
    const surface = ground();
    const depth = surface.field!.depth;
    depth.forEach((_, column) => (depth[column] = 14 + 40 * Math.exp(-(((column - 130) / 14) ** 2))));
    gust(surface, 20, windy(220));
    let steepest = 0;
    // The face of the mound, which without the separated air stays steeper.
    for (let column = 140; column < 200; column++) {
      steepest = Math.max(steepest, (depth[column]! - depth[column + 1]!) / 3);
    }
    expect(steepest).toBeLessThan(0.3);
  });
});

describe('a page left in a gale', () => {
  it('does not sweep its ground up into a tower at the edge', LONG, () => {
    const world = makeWorld({ wind: 220 });
    run(world, 180);
    const ground = world.scene.surfaces[0]!.field!;
    // Without snow arriving from upwind, what left the upwind side stood 136 px high at the other by now.
    expect(Math.max(...ground.depth)).toBeLessThan(100);
  });

  // Seed 1 on this page: 57 px here, 85 without the wind speeding up over a hill, 229 with no snow from upwind.
  it.each([
    ['storm', { storm: 1 }],
    ['wind of 200', { wind: 200 }],
  ])('leaves nothing bare and no high hill after three minutes of a %s', LONG, (_, weather) => {
    const world = makeWorld({ startDepth: 20, ...weather });
    run(world, 180);
    for (const { kind, field } of world.scene.surfaces) {
      const inner = Array.from(field!.depth.subarray(7, field!.columns - 7));
      expect(inner.filter((depth) => depth < 1).length / inner.length).toBeLessThan(0.03);
      if (kind === 'ground') expect(Math.max(...inner)).toBeLessThan(75);
    }
  });
});

describe('a storm of two minutes', () => {
  it.each([
    ['storm', resolveSettings('claude-style', { amount: 0, storm: 1, startDepth: 20 })],
    ['blizzard', resolveSettings('blizzard', { amount: 0 })],
  ])('levels the snow on an element far below its snowman (%s)', LONG, (_, weather) => {
    const world = makeWorld(weather);
    world.addSnowman(520, 1, 3, 1);
    run(world, 120);
    const surface = world.scene.surfaces[1]!;
    const crown = surface.y - Math.min(...world.balls.list.map((ball) => ball.y - ball.radius));
    const heights = [...ownHeights(surface.field!)].sort((a, b) => a - b);
    // Before, half of the box lay under 77 px of snow, and 95 px is all that the snowman has.
    expect(heights[Math.floor(heights.length / 2)]).toBeLessThan(0.45 * crown);
    expect(heights.at(-1)).toBeLessThan(0.75 * crown);
    expect(heights[Math.floor(heights.length / 10)]).toBeGreaterThan(10);
    expect(totalSnow(world)).toBeCloseTo(world.ledger.created - world.ledger.lost, 5);
  });
});

describe('the drift behind a snowman', () => {
  it('stays lower than the snowman, however long the blizzard lasts', { timeout: 60_000 }, () => {
    const world = makeWorld({ growth: 0, wind: 1.2, storm: 1, gustiness: 0, drift: 1, startDepth: 16 });
    world.addSnowman(550, 1, 3, 1);
    run(world, 25);
    const surface = world.scene.surfaces[1]!;
    const crown = Math.min(...world.balls.list.map((ball) => ball.y - ball.radius));
    const behind = Array.from({ length: 90 }, (_, i) => depthAt(surface, 580 + 3 * i));
    expect(Math.max(...behind)).toBeGreaterThan(30);
    expect(Math.max(...behind)).toBeLessThan(0.85 * (surface.y - crown));
  });
});

it('sheds snow from its windward end for good: it is not blown back into it to fall off again', () => {
  // Seen over many seeds, as a crumb that falls at just that moment counts too.
  const turns = [1, 2, 3, 4, 5, 6, 7, 8].map(turnsAtTheEnd);
  expect(turns.reduce((sum, count) => sum + count) / turns.length).toBeLessThan(10);
});

/** How often in 5 s of a blizzard the depth at the windward end turns from rising to falling or back. */
function turnsAtTheEnd(seed: number): number {
  const world = makeWorld(resolveSettings('blizzard'), seed);
  world.pile(20);
  run(world, 3);
  const surface = world.scene.surfaces[1]!;
  let turns = 0;
  let last = 0;
  let before = depthAt(surface, surface.x - 5);
  for (let step = 0; step < 300; step++) {
    world.step();
    const now = depthAt(surface, surface.x - 5);
    if (Math.abs(now - before) > 0.3) {
      if (last !== 0 && Math.sign(now - before) !== last) turns++;
      last = Math.sign(now - before);
    }
    before = now;
  }
  return turns;
}
