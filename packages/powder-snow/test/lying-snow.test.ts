/** Lying snow as a visitor sees it: slides, balls in deep snow, the ground, piling ahead and the ends (4.10, 4.11). */
import { describe, expect, it } from 'vitest';
import { areaForRadius, heightOf } from '../src/geometry';
import { CELL, GRAIN, GRAVITY, STEP, type Settings, type SnowField, type SurfaceSpec } from '../src/model';
import { emitGrain } from '../src/physics/air/grain-store';
import { snowRuns } from '../src/render/snow-shape';
import { PRESET_NAMES } from '../src/settings/presets';
import { resolveSettings } from '../src/settings/resolve';
import { SETTINGS } from '../src/settings/definitions';
import { takeNear } from '../src/snow/add-and-take';
import { markChanged } from '../src/snow/field';
import { World } from '../src/world';
import { makeWorld, run, totalSnow } from './helpers';

const PAGE = { width: 1092, height: 622 };
const CARD = { id: 1, x: 107, y: 398, width: 300, height: 110, radius: 24 };
const PILL = { id: 2, x: 506, y: 236, width: 320, height: 94, radius: 47 };
const SLAB = { id: 3, x: 730, y: 470, width: 270, height: 96, radius: 4 };

/** The boxes of the playground. */
function playground(changes: Partial<Settings> = {}, preset: (typeof PRESET_NAMES)[number] = 'claude-style', seed = 1) {
  return pageWith([CARD, PILL, SLAB], { amount: 0, ...changes }, preset, seed);
}

function pageWith(
  boxes: Omit<SurfaceSpec, 'kind' | 'active'>[],
  changes: Partial<Settings>,
  preset: (typeof PRESET_NAMES)[number] = 'claude-style',
  seed = 1,
): World {
  const world = new World(resolveSettings(preset, changes), seed);
  world.view = { x: 0, y: 0, ...PAGE };
  world.resize(PAGE.width, PAGE.height, true);
  world.setSurfaces(boxes.map((box) => ({ ...box, kind: 'surface', active: true })));
  return world;
}

const fieldOf = (world: World, index: number) => world.scene.surfaces[index]!.field!;
const heights = (field: SnowField) => Array.from({ length: field.columns }, (_, column) => heightOf(field, column));

/** Ground with a cliff of loose snow, 600 px wide and `height` px tall, and nothing beside it. */
function cliff(height: number) {
  const world = makeWorld({ growth: 0 });
  const field = fieldOf(world, 0);
  field.depth.fill(height, 0, 200);
  world.ledger.created += height * 200 * CELL;
  markChanged(field);
  return { world, field };
}

describe('a cliff of loose snow', () => {
  it.each([
    { height: 24, from: 0.25, to: 0.55 },
    { height: 80, from: 0.5, to: 0.9 },
    { height: 150, from: 0.8, to: 1.4 },
  ])('of $height px starts from rest, falls no faster than a stone and runs out', ({ height, from, to }) => {
    const { world, field } = cliff(height);
    const energy = () => field.depth.reduce((sum, depth) => sum + depth * depth, 0);
    const before = energy();
    const fallen: number[] = [];
    for (let step = 1; step <= 480; step++) {
      world.step();
      fallen.push(before - energy());
      const drop = height - Math.min(...field.depth.subarray(0, 200));
      expect(drop).toBeLessThan((GRAVITY / 2) * (step * STEP) ** 2 + 5);
    }
    const all = fallen.at(-1)!;
    expect(fallen[0]! / all).toBeLessThan(0.05);
    const most = (fallen.findIndex((share) => share >= 0.9 * all) + 1) * STEP;
    expect(most).toBeGreaterThan(from);
    expect(most).toBeLessThan(to);
    expect(field.awake).toBe(false);
    // The tongue: it lies further out than half the height, where a face at rest would end if nothing had run.
    expect(Array.from(field.depth, (depth) => depth > 1).lastIndexOf(true) - 200).toBeGreaterThan(height / 2 / CELL);
    const high = field.depth.findIndex((depth) => depth < 0.75 * height);
    const low = field.depth.findIndex((depth) => depth < 0.25 * height);
    const angle = (Math.atan(height / 2 / ((low - high) * CELL)) * 180) / Math.PI;
    expect(angle).toBeGreaterThan(33);
    expect(angle).toBeLessThan(40);
  });
});

describe('snow poured at a ball on the ground', () => {
  it.each([200, 215, 245, 262])('at x = %i runs over it and buries it where it lies', (x) => {
    const world = makeWorld({ growth: 0 });
    const field = fieldOf(world, 0);
    field.depth.fill(12);
    markChanged(field);
    const ball = world.balls.add(240, 900 - 12 - 24 + 2, areaForRadius(24), 0, 0);
    run(world, 2);
    world.ledger.created = totalSnow(world);
    let standing = 0;
    for (let step = 0; step < 460; step++) {
      for (let i = 0; step < 400 && step % 2 === 0 && i < 4; i++) {
        emitGrain(world.grains, x + 8 * Math.sin(step / 2) + 6 * i - 9, 660, 0, 200, 40, GRAIN.spray);
        world.ledger.created += 40;
      }
      world.step();
      const now = heights(field);
      const spike = now.some((height, i) => height - Math.max(now[i - 1] ?? 0, now[i + 1] ?? 0) > 20);
      standing = spike ? standing + 1 : 0;
      expect(standing).toBeLessThanOrEqual(5);
      // It may sink a little under the weight, and is not carried up by the snow that creeps under it.
      expect(ball.y).toBeGreaterThan(900 - 12 - 24 - 2);
    }
    const top = heights(field);
    expect(top[Math.floor(ball.x / CELL)]!).toBeGreaterThan(900 - ball.y + ball.radius + 20);
    const steps = top.slice(1).map((height, i) => Math.abs(height - top[i]!));
    expect(Math.max(...steps)).toBeLessThan(25);
    expect(Math.abs(ball.x - 240)).toBeLessThan(5);
    expect(totalSnow(world)).toBeCloseTo(world.ledger.created - world.ledger.lost, 4);
  });
});

describe('the ground under boxes', () => {
  it.each([13, 40])('rolls on under them after %i minutes, without trenches', (minutes) => {
    for (const seed of [1, 2, 3]) {
      const world = playground({}, 'claude-style', seed);
      world.pile(minutes);
      const height = heights(fieldOf(world, 0));
      const slope = height.slice(3).map((value, i) => Math.abs(value - height[i]!) / (3 * CELL));
      expect((Math.atan(Math.max(...slope)) * 180) / Math.PI).toBeLessThan(15);
    }
    const world = playground();
    world.pile(minutes);
    const under = heights(fieldOf(world, 0)).slice((CARD.x + 50) / CELL, (CARD.x + 250) / CELL);
    expect(Math.max(...under) - Math.min(...under)).toBeGreaterThanOrEqual(2);
  });
});

describe('snow piled ahead', () => {
  it.each([5, 20, 120])('%i minutes of it leaves no crumbs in the air and balances the books', (minutes) => {
    const world = playground();
    world.pile(minutes);
    expect(world.grains.count).toBe(0);
    expect(totalSnow(world)).toBeCloseTo(world.ledger.created - world.ledger.lost, 4);
  });

  it('on arrival is as deep in every preset as it is good to play with', () => {
    for (const preset of PRESET_NAMES) {
      const world = playground({}, preset);
      world.cover(32);
      for (const index of [1, 2]) {
        const middle = heights(fieldOf(world, index)).slice(30, -30);
        const mean = middle.reduce((sum, height) => sum + height, 0) / middle.length;
        expect(mean).toBeGreaterThan(27);
        expect(mean).toBeLessThan(36);
      }
      expect(world.grains.count).toBe(0);
      expect(totalSnow(world)).toBeCloseTo(world.ledger.created - world.ledger.lost, 4);
    }
  });
});

describe('the ends of the snow on a box', () => {
  it('have no kink in the drawn line, whatever the corner', () => {
    for (const box of [CARD, PILL, SLAB]) {
      for (const minutes of [13, 20, 60]) {
        const world = pageWith([box], { amount: 0 });
        world.pile(minutes);
        const field = fieldOf(world, 1);
        const [line] = snowRuns(field, 1, 'surface');
        const thick = line!.map((point) => point.bottom - point.top);
        // The bend of the corner itself is not the snow's.
        const base = (i: number) => field.base[Math.round(line![i]!.column)]!;
        for (let i = 2; i < line!.length - 2; i++) {
          const bend = line![i - 1]!.top - 2 * line![i]!.top + line![i + 1]!.top;
          const corner = base(i - 1) - 2 * base(i) + base(i + 1);
          expect(Math.abs(bend) - Math.abs(corner)).toBeLessThanOrEqual(1);
        }
        // No bead: an end is never thicker than the snow just behind it.
        expect(thick[0]!).toBeLessThan(thick[4]! + 1);
        expect(thick.at(-1)!).toBeLessThan(thick.at(-5)! + 1);
      }
    }
  });
});

describe('snow with nowhere to fall', () => {
  const box = { id: 1, x: 200, y: 400, width: 300, height: 110, radius: 24 };
  it.each([
    { where: 'at the side of the page', boxes: [{ ...box, x: 0 }] },
    { where: '2 px from it', boxes: [{ ...box, x: 2 }] },
    { where: '5 px from it', boxes: [{ ...box, x: 5 }] },
    { where: '14 px from it', boxes: [{ ...box, x: 14 }] },
    { where: '10 px from another box', boxes: [box, { ...box, id: 2, x: 510 }] },
    { where: '12 px from another box', boxes: [box, { ...box, id: 2, x: 512 }] },
  ])('comes to rest $where', ({ boxes }) => {
    const world = pageWith(boxes, { amount: 0 });
    world.pile(13);
    world.setSettings({ ...world.settings, growth: 0 });
    for (const surface of world.scene.surfaces.slice(1)) {
      const { depth, columns } = surface.field!;
      for (let i = 0; i < 12; i++) {
        depth[i]! += 30;
        depth[columns - 1 - i]! += 30;
      }
      markChanged(surface.field!);
    }
    run(world, 20);
    expect(world.resting).toBe(true);
    expect(world.grains.count).toBe(0);
  });
});

describe('numbers', () => {
  // A test for each preset: all in one took longer than a busy machine allows.
  it.each(PRESET_NAMES)('stay finite with every setting at either end, in %s', { timeout: 60_000 }, (preset) => {
    for (const [key, spec] of Object.entries(SETTINGS)) {
      if (spec.type !== 'number') continue;
      for (const value of [spec.min, spec.max]) {
        const world = playground({ [key]: value }, preset);
        world.pile(13);
        world.addBall(300, 1, 14, 100, 0);
        run(world, 0.1);
        const all = [...world.scene.surfaces.flatMap(({ field }) => (field ? heights(field) : []))];
        for (const ball of world.balls.list) all.push(ball.x, ball.y, ball.vx, ball.vy);
        expect(all.every(Number.isFinite), `${key} ${value}`).toBe(true);
      }
    }
  });

  it('stay finite when a hand scoops up the last trace of snow', () => {
    const world = makeWorld({ growth: 0 });
    fieldOf(world, 0).depth[100] = 1e-320;
    expect(takeNear(world.scene.surfaces[0]!, 100 * CELL, 8, 100)).toBe(0);
    expect(fieldOf(world, 0).depth.every(Number.isFinite)).toBe(true);
  });
});
