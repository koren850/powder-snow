/** Unusual play: what broke when many tried to break the snow on purpose, each in the smallest world that showed it. */
import { describe, expect, it } from 'vitest';
import type { Settings, Surface, SurfaceSpec } from '../src/model';
import { heightOf } from '../src/geometry';
import { settle, startCalm } from '../src/physics/rest';
import { PRESETS } from '../src/settings/presets';
import { createField, giveWay, ownHeights } from '../src/snow/field';
import type { World } from '../src/world';
import { hand, LONG, makeWorld, run, totalSnow } from './helpers';

const BOX: SurfaceSpec = { id: 1, x: 320, y: 400, width: 656, height: 100, radius: 20, kind: 'surface', active: true };
const SOLID: SurfaceSpec = { ...BOX, kind: 'solid' };
const BARE = { startDepth: 0, growth: 0 };

const surfaceOf = (world: World, id: number): Surface => world.scene.surfaces.find((surface) => surface.id === id)!;
const heights = (world: World, id: number): number[] => {
  const field = surfaceOf(world, id).field!;
  return Array.from({ length: field.columns }, (_, column) => heightOf(field, column));
};
const deepest = (world: World, id: number): number => Math.max(...heights(world, id));

/** A world without snow whose box only stops balls. */
function solidWorld(box: SurfaceSpec = SOLID, changes?: Partial<Settings>): World {
  const world = makeWorld({ ...BARE, ...changes });
  world.setSurfaces([box]);
  return world;
}

describe('snow that is heaped up by hand', () => {
  it('sinks until it is about as high as snow can lie, however many balls break on one spot', LONG, () => {
    // One broken ball more or less changes how high a single pile ends, so several are taken together.
    const seeds = [1, 2, 3, 4];
    const shares = seeds.map((seed) => {
      const world = makeWorld({ maxBalls: 4 }, seed);
      for (let ball = 0; ball < 150; ball++) {
        world.addBall(500 + (ball % 5) * 20, 1, 18, 0, 0);
        run(world, 0.1);
      }
      run(world, 25);
      return deepest(world, 1) / Math.max(...surfaceOf(world, 1).field!.cap);
    });
    expect(shares.reduce((sum, share) => sum + share, 0) / seeds.length).toBeLessThan(2);
  });

  it('does not become a wall when the page gets narrow', () => {
    const world = makeWorld({ maxBalls: 0 });
    world.catchUp(3600);
    world.resize(320, 900, true);
    const most = Math.max(...surfaceOf(world, 0).field!.cap);
    expect(deepest(world, 0)).toBeLessThan(1.45 * most + 11);
  });

  it('is not laid again on an element that was away for a while', () => {
    const world = makeWorld({ startDepth: 20, growth: 0 });
    const before = totalSnow(world);
    for (let time = 0; time < 3; time++) {
      world.setSurfaces([]);
      run(world, 1);
      world.setSurfaces([BOX]);
      run(world, 1);
    }
    expect(deepest(world, 1)).toBeLessThan(1);
    expect(totalSnow(world)).toBeLessThan(before + 1);
  });

  it('slopes down to a ball that has stood in set snow for an hour', LONG, () => {
    const world = makeWorld({ ...PRESETS['wet-snow'], amount: 0, startDepth: 0 });
    world.addBall(650, 1, 14, 0, 0);
    run(world, 1);
    for (let minute = 0; minute < 30; minute++) {
      world.catchUp(60);
      run(world, 0.5);
    }
    const all = heights(world, 1);
    const steepest = Math.max(...all.slice(20, -20).map((height, at) => Math.abs(height - all[at + 19]!)));
    expect(deepest(world, 1)).toBeGreaterThan(20);
    expect(steepest).toBeLessThan(25);
  });
});

describe('an element that moves under or into balls', () => {
  it('lets a snowman fall that it no longer reaches under', () => {
    const square = { ...SOLID, radius: 0 };
    const world = solidWorld(square);
    world.addSnowman(900, 1, 3, 1);
    run(world, 1);
    world.setSurfaces([{ ...square, width: 575 }]); // it now ends 5 px left of the snowman's middle
    run(world, 3);
    expect(world.balls.list.every(({ y, radius }) => y + radius > SOLID.y + 200)).toBe(true);
  });

  it('pushes a ball aside however fast it comes, and does not break it', () => {
    const world = solidWorld({ ...SOLID, y: 800, x: 600 });
    world.addBall(500, 0, 16, 0, 0);
    run(world, 1);
    for (let x = 600; x > 300; x -= 10) {
      world.setSurfaces([{ ...SOLID, y: 800, x }]);
      run(world, 1 / 60);
    }
    expect(world.balls.list).toHaveLength(1);
    expect(world.balls.list[0]!.x).toBeLessThan(310);
  });

  it('passes over the balls of a page that scrolls when it stays with the window', () => {
    const world = solidWorld();
    world.setSurfaces([{ ...SOLID, y: -100, x: 0, width: 1300, pinned: true }]);
    world.addSnowman(700, 0, 3, 1);
    run(world, 1);
    for (let y = -100; y < 900; y += 20) {
      world.setSurfaces([{ ...SOLID, y, x: 0, width: 1300, pinned: true }]);
      run(world, 1 / 60);
    }
    run(world, 1);
    expect(world.balls.list).toHaveLength(3);
    expect(world.balls.bonds).toHaveLength(2);
  });

  it('does not send a snowman flying that it has pressed down', () => {
    const world = solidWorld();
    const lid: SurfaceSpec = { ...SOLID, id: 2, height: 60 };
    world.setSurfaces([SOLID, { ...lid, y: 200 }]);
    world.addSnowman(700, 1, 3, 1);
    run(world, 1);
    const top = Math.min(...world.balls.list.map(({ y, radius }) => y - radius));
    for (let y = top - 60; y < top + 30; y += 3) {
      world.setSurfaces([SOLID, { ...lid, y: y - 60 }]);
      run(world, 1 / 60);
    }
    world.setSurfaces([SOLID, { ...lid, y: 100 }]);
    let fastest = 0;
    for (let step = 0; step < 90; step++) {
      run(world, 1 / 60);
      fastest = Math.max(fastest, ...world.balls.list.map(({ vy }) => -vy));
    }
    expect(world.balls.bonds).toHaveLength(2);
    expect(fastest).toBeLessThan(180);
  });
});

describe('balls', () => {
  it('come to rest where they only turn on one spot, as some in a heap would for ever', () => {
    const world = makeWorld(BARE);
    world.addBall(600, 1, 16, 0, 0);
    const ball = world.balls.list[0]!;
    startCalm(ball);
    const turnFor = (seconds: number) => {
      for (let step = 0; step < 60 * seconds; step++) {
        ball.angle += 0.05;
        settle([ball], [], 1 / 60);
      }
    };
    turnFor(3);
    expect(ball.calmFor).toBeLessThan(0.1);
    turnFor(3);
    expect(ball.calmFor).toBeGreaterThan(1);
  });

  it('sink further into softer snow, up to the softest', () => {
    const [firm, soft, softest] = [0.3, 1.5, 3].map((compaction) => {
      const world = makeWorld({ startDepth: 50, growth: 0, compaction });
      world.addBall(650, 1, 16, 0, 0);
      run(world, 3);
      const [ball] = world.balls.list;
      return ball!.y + ball!.radius;
    });
    expect(soft!).toBeGreaterThan(firm! + 0.8);
    expect(softest!).toBeGreaterThan(soft! + 0.1);
  });

  it('break from the same height every time', () => {
    const outcomes = [120, 200].map((fall) =>
      [1, 2, 3, 4, 5, 6].map((seed) => {
        const world = makeWorld({ ...PRESETS.realistic, amount: 0, wind: 0 }, seed);
        world.addBall(650, 1, 16, 0, 0);
        world.balls.list[0]!.y -= fall;
        run(world, 2);
        return world.balls.list.length;
      }),
    );
    expect(outcomes).toEqual([Array(6).fill(1), Array(6).fill(0)]);
  });

  it('are rolled up by a hand that is quick, but looks slow because the snow is in slow motion', () => {
    const world = makeWorld({ startDepth: 30, growth: 0, timeScale: 0.35 });
    const mouse = hand(world);
    mouse.move(420, 385, 0);
    mouse.move(700, 385, 0.28);
    expect(world.balls.list.length).toBeGreaterThan(0);
  });

  it('bounce on snow with bounce at its highest', () => {
    const world = makeWorld({ ...PRESETS.bouncy, amount: 0 });
    world.addBall(650, 1, 16, 0, 0);
    const ball = world.balls.list[0]!;
    ball.y -= 150;
    let lowest = 0;
    let rebound = 0;
    for (let step = 0; step < 180; step++) {
      run(world, 1 / 60);
      if (ball.vy < 0) rebound = Math.max(rebound, lowest - ball.y);
      else lowest = Math.max(lowest, ball.y);
    }
    expect(rebound).toBeGreaterThan(40);
  });

  it('are rolled up in front of a box that snow lies before', () => {
    const world = makeWorld({ startDepth: 40, growth: 0 });
    world.setSurfaces([{ ...SOLID, y: 800 }]);
    const mouse = hand(world);
    mouse.move(600, 895, 0);
    expect(mouse.press()).toBe(true);
    run(world, 0.8);
    mouse.release();
    run(world, 2);
    expect(world.balls.list).toHaveLength(1);
  });
});

describe('a new snowman', () => {
  it('stands beside a rounded end rather than on it', () => {
    for (let x = 322; x < 345; x += 4) {
      const world = makeWorld(BARE);
      world.setSurfaces([{ ...BOX, radius: 50 }]);
      expect(world.addSnowman(x, 1, 3, 1)).toBe(true);
      run(world, 3);
      expect(world.balls.bonds, `at ${x}`).toHaveLength(2);
    }
  });

  it('goes where all of it is on screen', () => {
    const world = makeWorld(BARE);
    world.top = 380;
    world.addSnowman(650, null, 3, 1);
    expect(Math.min(...world.balls.list.map(({ y, radius }) => y - radius))).toBeGreaterThan(380);
  });
});

describe('storms', () => {
  it('take more snow away the harder they blow', LONG, () => {
    const left = [60, 150, 300].map((wind) => {
      const world = makeWorld({ startDepth: 60, growth: 0, wind, storm: 1, maxBalls: 0 });
      run(world, 40);
      return heights(world, 1).reduce((sum, height) => sum + height, 0);
    });
    expect(left[1]).toBeLessThan(left[0]!);
    expect(left[2]).toBeLessThan(left[1]!);
  });

  it('do not leave the upper sky empty when they end', () => {
    const world = makeWorld({ amount: 4, storm: 1, wind: 150 });
    run(world, 20);
    world.setSettings({ ...world.settings, amount: 1, storm: 0, wind: 0 });
    run(world, 12);
    const { y, count } = world.flakes;
    const upper = Array.from(y.subarray(0, count)).filter((at) => at < 150).length;
    expect(upper).toBeGreaterThan(10);
  });
});

it('keeps snow low that is pressed under a ball when the snow turns springy', () => {
  const field = createField(300, 0);
  field.depth.fill(20);
  field.firm.fill(20);
  field.packed.fill(8);
  field.give = 0.8;
  field.ceiling.fill(30, 40, 50);
  const before = heightOf(field, 60);
  const under = ownHeights(field)[45]!;
  expect(giveWay(field, 0.2)).toBeGreaterThan(0);
  expect(ownHeights(field)[45]).toBeCloseTo(under);
  expect(heightOf(field, 60)).toBeGreaterThan(before);
});
