/** Pushing snow with the pointer, watched during the push and not only once it lies still (architecture, section 5). */
import { describe, expect, it } from 'vitest';
import { GRAIN, STEP, type Surface } from '../../src/model';
import { columnX, ownHeights } from '../../src/snow/field';
import type { World } from '../../src/world';
import { hand, makeWorld, run, totalSnow } from '../helpers';

const BOX_TOP = 400;
const BOX_END = 976;
const GROUND = 900;

const boxOf = (world: World) => world.scene.surfaces.find((surface) => surface.id === 1)!;
const groundOf = (world: World) => world.scene.surfaces.find((surface) => surface.kind === 'ground')!;
const top = (surface: Surface) => Math.max(...ownHeights(surface.field!));

/** Pushes `length` px along the box, 6 px above it, through `depth` px of snow. */
function pushOnBox(depth: number, length: number) {
  const world = makeWorld({ startDepth: depth, growth: 0, pickup: 0 });
  run(world, 0.1);
  const box = boxOf(world);
  const before = ownHeights(box.field!);
  const total = totalSnow(world);
  const mouse = hand(world);
  mouse.move(420, BOX_TOP - 60, 0);
  mouse.move(420, BOX_TOP - 6, 0.05);
  mouse.move(420 + length, BOX_TOP - 6, length / 250);
  const pointer = 420 + length;
  const rises = [...ownHeights(box.field!)].map((height, column) => ({
    ahead: columnX(box, column) - pointer,
    by: height - before[column]!,
  }));
  return { world, box, total, rises: rises.filter(({ ahead }) => ahead > 0) };
}

describe('the bank that the pointer pushes', () => {
  it.each([
    [24, 120],
    [60, 180],
  ])('keeps to the pointer: after 100 px through %i px of snow it ends within %i px', (depth, furthest) => {
    const { rises } = pushOnBox(depth, 100);
    // Crumbs that flew further may lie there, but no more than a dusting.
    for (const { ahead, by } of rises)
      if (ahead > furthest && ahead < 400) expect(Math.abs(by), `${ahead} px ahead`).toBeLessThan(0.5);
  });

  it.each([24, 60])('has a front that slopes as loose snow does, in %i px of snow', (depth) => {
    const { rises } = pushOnBox(depth, 100);
    const crest = Math.max(...rises.map(({ by }) => by));
    const front = rises.slice(rises.findIndex(({ by }) => by === crest));
    const high = front.find(({ by }) => by < 0.8 * crest)!;
    const low = front.find(({ by }) => by < 0.2 * crest)!;
    const angle = (Math.atan((high.by - low.by) / (low.ahead - high.ahead)) * 180) / Math.PI;
    expect(angle).toBeGreaterThan(25);
    expect(angle).toBeLessThan(42);
  });

  it('stops growing on a long push, and the surplus runs back over the pointer into a low track', () => {
    const world = makeWorld({ startDepth: 40, growth: 0, pickup: 0 });
    const ground = groundOf(world);
    const total = totalSnow(world);
    const mouse = hand(world);
    mouse.move(150, GROUND - 100, 0);
    mouse.move(150, GROUND - 10, 0.1);
    mouse.move(550, GROUND - 10, 1.6);
    const half = top(ground);
    mouse.move(950, GROUND - 10, 1.6);
    expect(Math.abs(top(ground) - half)).toBeLessThan(4);
    run(world, 2);
    const heights = ownHeights(ground.field!);
    const track = [...heights].filter((_, column) => Math.abs(columnX(ground, column) - 700) < 150);
    expect(Math.min(...track)).toBeGreaterThan(5);
    expect(Math.max(...track)).toBeLessThan(35); // lower than the snow that lay there
    expect(Math.abs(totalSnow(world) / total - 1)).toBeLessThan(1e-6);
  });

  it.each([
    [60, 700, 1, 170],
    [60, 1200, 2, 170],
    [24, 1200, 2, 100],
  ])('never towers at the side of the page: %i px of snow from x %i in %f s stays under %i px', (depth, x, s, most) => {
    const world = makeWorld({ startDepth: depth, growth: 0, pickup: 0 });
    const ground = groundOf(world);
    const mouse = hand(world);
    mouse.move(x, 600, 0);
    mouse.move(x, GROUND - 15, 0.2);
    let tallest = 0;
    let steepest = 0;
    for (let step = 0, steps = s / STEP; step < steps; step++) {
      mouse.move(x + ((5 - x) * (step + 1)) / steps, GROUND - 15, STEP);
      const heights = ownHeights(ground.field!);
      tallest = Math.max(tallest, ...heights);
      heights.forEach(
        (height, i) => (steepest = Math.max(steepest, Math.abs(height - (heights[i + 3] ?? height)) / 9)),
      );
    }
    expect(tallest).toBeLessThan(most);
    expect(steepest).toBeLessThan(2.75); // 70 degrees, right at the pointer; it was a wall of 89
  });

  it('drops no snow off the end of an element before it gets there, and then no faster than the pointer', () => {
    const world = makeWorld({ startDepth: 24, growth: 0, pickup: 0, spray: 0 }); // spray may fly over the end, ahead of the bank
    run(world, 0.1);
    const box = boxOf(world);
    const before = ownHeights(box.field!);
    const mouse = hand(world);
    const speed = 330;
    mouse.move(380, BOX_TOP - 60, 0);
    mouse.move(380, BOX_TOP - 6, 0.05);
    let fell = false;
    for (let x = 380; x < 900; x += speed * STEP) {
      mouse.move(x, BOX_TOP - 6, STEP);
      const { grains } = world;
      for (let i = 0; i < grains.count; i++) {
        if (grains.x[i]! < BOX_END + 6) continue;
        expect(Math.abs(grains.vx[i]!)).toBeLessThanOrEqual(speed);
        if (!fell) {
          const pushed = [...ownHeights(box.field!)].map((height, column) => height - before[column]! > 1);
          expect(columnX(box, pushed.lastIndexOf(true))).toBeGreaterThan(BOX_END - 30);
        }
        fell = true;
      }
    }
    expect(fell).toBe(true);
  });
});

describe('the pointer deep under the snow', () => {
  function buried(under: number) {
    const world = makeWorld({ startDepth: 0, growth: 0, pickup: 0 });
    const ground = groundOf(world);
    ground.field!.depth.fill(150);
    const mouse = hand(world);
    mouse.move(300, GROUND - 210, 0);
    mouse.move(300, GROUND - 150 + under, 0.3);
    return { world, ground, mouse, y: GROUND - 150 + under };
  }

  it('ploughs a furrow that depends on where it is, and never down to itself from far below', () => {
    const furrow = (under: number) => {
      const { ground, mouse, y } = buried(under);
      mouse.move(700, y, 1.2);
      return 150 - ownHeights(ground.field!)[Math.floor(500 / 3)]!;
    };
    const [shallow, middle, deep] = [20, 60, 100].map(furrow) as [number, number, number];
    expect(shallow).toBeCloseTo(29.5, 0);
    expect(middle).toBeGreaterThan(shallow + 10);
    expect(deep).toBeLessThan(middle - 5); // the more snow lies over it, the more closes behind it
  });

  it.each([60, 100])('does not drill down when it trembles %i px under the top', (under) => {
    const { ground, mouse, y } = buried(under);
    const lowest = () => Math.min(...ownHeights(ground.field!));
    const before = lowest();
    for (let step = 0; step < 60; step++) mouse.move(step % 2 ? 300 : 302, y, STEP);
    expect(before - lowest()).toBeLessThan(10);
  });
});

describe('snow that a stroke throws up', () => {
  /** A fast stroke along the whole box, and off its end. */
  function stroke(look: (world: World) => void, changes = {}) {
    const world = makeWorld({ startDepth: 24, growth: 0, pickup: 0, ...changes });
    run(world, 0.1);
    const mouse = hand(world);
    mouse.move(340, BOX_TOP - 8, 0);
    for (let x = 340; x < 1010; x += 1200 * STEP) {
      mouse.move(x, BOX_TOP - 8, STEP);
      look(world);
    }
    return world;
  }

  it.each([1, 0.17])('flies in pieces as large as their snow, at gravity %f', (gravity) => {
    stroke(
      ({ grains }) => {
        for (let i = 0; i < grains.count; i++) {
          if (grains.kind[i] === GRAIN.spray) expect(grains.area[i]!).toBeLessThanOrEqual(20);
          expect(grains.area[i]!).toBeLessThanOrEqual(260);
        }
      },
      { gravity },
    );
  });

  it('goes over the end of an element as clods and crumbs, which spread where they land', () => {
    let clods = 0;
    const world = stroke(({ grains }) => {
      const kinds = grains.kind.subarray(0, grains.count);
      clods = Math.max(clods, kinds.filter((kind) => kind === GRAIN.lump).length);
    });
    expect(clods).toBeGreaterThan(3);
    run(world, 3);
    // It came down as one spike of more than 120 px.
    expect(top(groundOf(world))).toBeLessThan(90);
  });
});
