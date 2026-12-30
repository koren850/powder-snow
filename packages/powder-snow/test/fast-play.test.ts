/** Quick hands: boxes, balls and swipes that go further in a step than a ball is wide. */
import { describe, expect, it } from 'vitest';
import { closestOnRounded } from '../src/geometry';
import { STEP, type Ball, type SurfaceSpec } from '../src/model';
import { emitGrain } from '../src/physics/air/grain-store';
import { pushAlong } from '../src/physics/keep-inside';
import { topAt } from '../src/snow/field';
import type { World } from '../src/world';
import { hand, makeWorld, run } from './helpers';

const LOWER: SurfaceSpec = { id: 1, x: 300, y: 500, width: 400, height: 90, radius: 20, kind: 'surface', active: true };
const UPPER: SurfaceSpec = { ...LOWER, id: 2, y: 250 };
const SLAB: SurfaceSpec = { ...LOWER, id: 3, x: 800, y: 600, radius: 0, kind: 'solid' };

function twoBoxes(...boxes: SurfaceSpec[]): World {
  const world = makeWorld({ startDepth: 24, growth: 0 });
  world.setSurfaces(boxes);
  return world;
}

/** A ball of radius 14 put down on what lies under it. */
function put(world: World, x: number, above: SurfaceSpec): Ball {
  world.addBall(x, above.id, 14, 0, 0);
  return world.balls.list.at(-1)!;
}

/** Moves one box in a straight line, with one reading of the page before each step. */
function drag(world: World, boxes: SurfaceSpec[], moved: SurfaceSpec, x: number, y: number, seconds: number): void {
  const steps = Math.round(seconds / STEP);
  const from = { x: moved.x, y: moved.y };
  for (let step = 1; step <= steps; step++) {
    moved.x = from.x + ((x - from.x) * step) / steps;
    moved.y = from.y + ((y - from.y) * step) / steps;
    world.setSurfaces(boxes.map((box) => ({ ...box })));
    world.step();
  }
}

const topUnder = (world: World, id: number, ball: Ball) =>
  topAt(
    world.scene.surfaces.find((surface) => surface.id === id)!,
    ball.x,
  );

/** The nearest that two balls come, as a share of touching. */
const closest = ({ balls: { list } }: World) =>
  Math.min(
    ...list.flatMap((a, i) => list.slice(0, i).map((b) => Math.hypot(a.x - b.x, a.y - b.y) / (a.radius + b.radius))),
  );

describe('a box that is dragged over another', () => {
  it.each(['up', 'down'])('does not swallow the balls that lie on the one it passes, going %s', (way) => {
    const [upper, lower] = [{ ...UPPER }, { ...LOWER }];
    const world = twoBoxes(upper, lower);
    const balls = [put(world, 450, upper), put(world, 520, upper)];
    run(world, 2);
    if (way === 'up') drag(world, [upper, lower], lower, 340, 150, 0.2);
    else drag(world, [upper, lower], upper, 340, 600, 0.2);
    run(world, 1);
    for (const ball of balls) {
      expect(world.balls.list).toContain(ball);
      expect(ball.support).toBe(1);
      // Most of it is above the snow.
      expect(topUnder(world, 1, ball)).toBeGreaterThan(ball.y);
    }
  });

  it('takes up a heap of loose balls without pressing them into one', () => {
    const [upper, lower] = [{ ...UPPER }, { ...LOWER }];
    const world = twoBoxes(upper, lower);
    world.settings = { ...world.settings, stickiness: 0 };
    for (const x of [480, 509, 538, 494, 524, 509]) put(world, x, upper);
    run(world, 3);
    const before = closest(world);
    drag(world, [upper, lower], lower, 300, 100, 5 * STEP);
    expect(closest(world)).toBeGreaterThan(Math.min(0.8, before));
    expect(world.balls.list).toHaveLength(6);
  });

  it('takes up a ball clear of those that ride on it', () => {
    const world = twoBoxes({ ...LOWER });
    const [riding, taken] = [put(world, 500, LOWER), put(world, 510, LOWER)];
    taken.y = riding.y + 10;
    pushAlong([taken], [], 'y', -1, () => 12, Infinity, [riding]);
    expect(closest(world)).toBeGreaterThan(0.95);
  });

  it('takes the balls on it along behind the other, unbroken', () => {
    const [upper, slab] = [{ ...UPPER }, { ...SLAB, x: 300 }];
    const world = twoBoxes(upper, slab);
    const ball = put(world, 500, slab);
    run(world, 2);
    drag(world, [upper, slab], slab, 300, 310, 0.3);
    run(world, 0.5);
    drag(world, [upper, slab], slab, 300, 120, 0.2);
    run(world, 1);
    expect(world.balls.list).toEqual([ball]);
    expect(ball.support).toBe(3);
    expect(Math.abs(ball.y + ball.radius - 120)).toBeLessThan(2);
  });

  it('keeps a snowman whole that goes back and forth behind the other', () => {
    const [upper, slab] = [{ ...UPPER }, { ...SLAB, x: 300 }];
    const world = twoBoxes(upper, slab);
    world.addSnowman(500, 3, 3, 14);
    run(world, 3);
    for (const y of [270, 330, 262, 340, 290, 120]) {
      drag(world, [upper, slab], slab, 300, y, 0.2);
      expect(closest(world)).toBeGreaterThan(0.7);
    }
    expect(world.balls.bonds).toHaveLength(2);
  });

  it('leaves everything where it is on a page that scrolls', () => {
    const boxes = [{ ...UPPER }, { ...LOWER, y: 345 }];
    const world = twoBoxes(...boxes);
    const balls = [put(world, 500, UPPER), put(world, 720 - 60, UPPER)];
    run(world, 2);
    const before = balls.map(({ x, y }) => ({ x, y }));
    world.setSurfaces(boxes.map((box) => ({ ...box, x: box.x + 160, y: box.y - 200 })));
    balls.forEach((ball, i) => {
      expect(ball.x).toBeCloseTo(before[i]!.x + 160, 6);
      expect(ball.y).toBeCloseTo(before[i]!.y - 200, 6);
      expect(ball.vx).toBeCloseTo(0, 6);
    });
  });
});

describe('a box that comes at several balls', () => {
  it('pushes them before it side by side, and freezes none to a snowman', () => {
    const slab = { ...SLAB, x: 900, y: 420 };
    const world = twoBoxes({ ...LOWER }, slab);
    world.addSnowman(600, 1, 3, 14);
    put(world, 450, LOWER);
    put(world, 500, LOWER);
    run(world, 3);
    const bonds = world.balls.bonds.length;
    let nearest = Infinity;
    for (let turn = 0; turn < 12; turn++) {
      drag(world, [{ ...LOWER }, slab], slab, slab.x - 45, 420, STEP);
      nearest = Math.min(nearest, closest(world));
      expect(world.balls.bonds.length).toBeLessThanOrEqual(bonds);
      for (const ball of world.balls.list) {
        const { distance } = closestOnRounded({ ...slab }, slab.radius, ball.x, ball.y);
        expect(distance).toBeGreaterThan(0.8 * ball.radius);
      }
    }
    expect(nearest).toBeGreaterThan(0.7);
    expect(world.balls.list).toHaveLength(5);
  });
});

describe('balls with nowhere to go', () => {
  /** The nearest that two balls come while the box is dragged. */
  function closestDuring(world: World, box: SurfaceSpec, x: number, steps: number): number {
    let least = Infinity;
    const from = box.x;
    for (let step = 1; step <= steps; step++) {
      drag(world, [box], box, from + ((x - from) * step) / steps, box.y, STEP);
      least = Math.min(least, closest(world));
    }
    return least;
  }

  it.each([1, 3])('are passed over by a box that presses %i of them against the side of the page', (count) => {
    const box = { ...SLAB, x: 100, y: 780 };
    const world = twoBoxes(box);
    const { width } = world.scene;
    if (count === 1) world.addSnowman(width - 60, 0, 3, 1);
    else for (let i = 0; i < count; i++) world.addBall(width - 50 - 34 * i, 0, 14, 0, 0);
    run(world, 2);
    const before = world.balls.list.length;
    expect(closestDuring(world, box, width - box.width, 12)).toBeGreaterThan(0.6);
    run(world, 1);
    expect(world.balls.list).toHaveLength(before);
  });

  it('are pushed along by a ball that a box carries at them', () => {
    const box = { ...LOWER };
    const world = twoBoxes(box);
    put(world, 680, box);
    run(world, 2);
    const carried = world.balls.list[0]!;
    world.addSnowman(900, 0, 3, 1);
    const stack = world.balls.list.slice(1);
    const base = Math.max(...stack.map((ball) => ball.y));
    for (const ball of stack) {
      ball.y += carried.y - base;
      ball.previousY = ball.y;
    }
    world.setSurfaces([{ ...box, x: 510 }]);
    expect(closest(world)).toBeGreaterThan(0.6); // before any step could part them
    expect(world.balls.bonds).toHaveLength(2);
  });

  it('stay whole when the page gets narrow and is laid out anew', () => {
    const world = twoBoxes({ ...SLAB });
    world.addSnowman(1100, 0, 3, 1);
    run(world, 2);
    const { height } = world.scene;
    world.resize(364, height, true);
    world.setSurfaces([{ ...SLAB, x: 30, width: 320, radius: 48, height: 96, y: height - 147 }]);
    run(world, 3);
    expect(world.balls.list).toHaveLength(3);
    expect(world.balls.bonds).toHaveLength(2);
    expect(closest(world)).toBeGreaterThan(0.6);
  });
});

describe('a quick swipe', () => {
  it.each([1500, 2500, 4000])('knocks a ball on its own aside at %d px/s, but not out of reach', (speed) => {
    const world = makeWorld({ startDepth: 0, growth: 0 });
    const mouse = hand(world);
    world.addBall(600, 1, 14, 0, 0);
    run(world, 1);
    const ball = world.balls.list[0]!;
    const before = ball.x;
    mouse.move(400, ball.y, 0);
    mouse.move(800, ball.y, 400 / speed);
    run(world, 1);
    expect(ball.x).toBeGreaterThan(before + 15);
    expect(ball.x).toBeLessThan(before + 120);
  });
});

describe('crumbs do not fall in a line', () => {
  /** How far apart the crumbs are that have left the side at x = 300, once they are well below its top. */
  function spreadOf(world: World): number {
    const { x, y, count } = world.grains;
    const falling = Array.from({ length: count }, (_, i) => i).filter((i) => y[i]! > 600 && x[i]! < 300);
    expect(falling.length).toBeGreaterThan(10);
    const middle = falling.reduce((sum, i) => sum + x[i]!, 0) / falling.length;
    return Math.sqrt(falling.reduce((sum, i) => sum + (x[i]! - middle) ** 2, 0) / falling.length);
  }

  const besideSolid = () => {
    const world = makeWorld({ startDepth: 0, growth: 0 });
    world.setSurfaces([{ ...SLAB, x: 300, y: 450, height: 200 }]);
    return world;
  };

  it('after they have struck the side of a box', () => {
    const world = besideSolid();
    for (let i = 0; i < 30; i++) emitGrain(world.grains, 280, 470 + 2 * i, 400, 0, 2 + 0.1 * i);
    run(world, 0.5);
    expect(spreadOf(world)).toBeGreaterThan(4);
  });

  it('off the end of a box that holds no snow', () => {
    const world = besideSolid();
    for (let i = 0; i < 30; i++) emitGrain(world.grains, 303 + i, 445, 0, 0, 2 + 0.1 * i);
    run(world, 0.85);
    expect(spreadOf(world)).toBeGreaterThan(4);
  });
});
