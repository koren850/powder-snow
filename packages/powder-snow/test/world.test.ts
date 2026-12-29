/** The whole world: it stays sane under any play, repeats exactly, and loses no snow. */
import { describe, expect, it } from 'vitest';
import { createRandom } from '../src/math';
import { GRAIN, STEP, type SurfaceSpec } from '../src/model';
import { SETTINGS } from '../src/settings/definitions';
import { PRESET_NAMES } from '../src/settings/presets';
import { resolveSettings } from '../src/settings/resolve';
import { addSnow } from '../src/snow/add-and-take';
import { totalArea } from '../src/snow/field';
import { World } from '../src/world';
import { hand, LONG, makeWorld, run, totalSnow } from './helpers';

const BOX: SurfaceSpec = { id: 1, x: 320, y: 400, width: 656, height: 100, radius: 20, kind: 'surface', active: true };

/** Everything that moves or piles up is a finite number inside the world, and no snow has come or gone unbooked. */
function expectSane(world: World): void {
  const { width, height } = world.scene;
  for (const ball of world.balls.list) {
    for (const value of [ball.x, ball.y, ball.vx, ball.vy, ball.spin, ball.radius]) {
      expect(Number.isFinite(value)).toBe(true);
    }
    expect(ball.x).toBeGreaterThan(-ball.radius);
    expect(ball.x).toBeLessThan(width + ball.radius);
    expect(ball.y).toBeLessThan(height + ball.radius);
  }
  // A joint to a ball that is gone would hold the other one to nothing.
  for (const { a, b } of world.balls.bonds) expect(world.balls.list).toEqual(expect.arrayContaining([a, b]));
  const { count, x, y, vx, vy } = world.grains;
  for (const values of [x, y, vx, vy]) expect(values.subarray(0, count).every(Number.isFinite)).toBe(true);
  for (const { field } of world.scene.surfaces) {
    if (!field) continue;
    for (const depth of field.depth) expect(depth >= 0 && depth < 2000).toBe(true);
  }
  const booked = world.ledger.created - world.ledger.lost;
  expect(Math.abs(totalSnow(world) - booked)).toBeLessThan(1e-6 + booked * 1e-9);
}

/** Random presses, sweeps, throws and buttons. */
function play(world: World, seed: number, moves: number): void {
  const random = createRandom(seed);
  const mouse = hand(world);
  for (let move = 0; move < moves; move++) {
    const x = random() * 1300;
    const y = 200 + random() * 700;
    const choice = random();
    if (choice < 0.15) world.addSnowman(x, null, 2 + Math.floor(random() * 2), 0.6 + random());
    else if (choice < 0.3) world.addBall(x, null, 4 + random() * 24, random() * 600 - 300, -random() * 300);
    else if (choice < 0.6) mouse.move(x, y, 0.05 + random() * 0.4);
    else if (world.balls.list.length > 0 && choice < 0.8) {
      const ball = world.balls.list[Math.floor(random() * world.balls.list.length)]!;
      mouse.move(ball.x, ball.y, 0);
      mouse.press();
      mouse.move(x, y, 0.05 + random() * 0.5);
      mouse.release();
    } else {
      mouse.move(x, 395, 0);
      mouse.press();
      mouse.move(x + random() * 300 - 150, 395, 0.6);
      mouse.release();
    }
    run(world, random() * 0.3);
    expectSane(world);
  }
}

describe('random play', () => {
  for (let seed = 1; seed <= 8; seed++) {
    it(`stays finite, in bounds and conserved (seed ${seed})`, () => {
      const world = makeWorld({ startDepth: 12, growth: 20, wind: seed % 2 === 0 ? 200 : 0 });
      play(world, seed, 40);
    });
  }
});

describe('a wind that is set while all is still', () => {
  it('gets up instead of waiting for something else to move', () => {
    const world = makeWorld({ startDepth: 10, growth: 0 });
    run(world, 20);
    expect(world.resting).toBe(true);
    world.setSettings({ ...world.settings, wind: 200 });
    expect(world.resting).toBe(false);
    run(world, 0.1);
    expect(world.resting).toBe(false);
  });
});

describe('frame rate', () => {
  function after(framesPerSecond: number): string {
    const world = makeWorld({ startDepth: 10, wind: 150, amount: 1, growth: 10 });
    world.addSnowman(640, 1, 3, 1);
    world.addBall(200, 0, 14, 300, -200);
    for (let frame = 0; frame < 4 * framesPerSecond; frame++) world.advance(1 / framesPerSecond);
    const balls = world.balls.list.map((ball) => [ball.x, ball.y, ball.angle]);
    const snow = world.scene.surfaces.map((surface) => Array.from(surface.field!.depth));
    return JSON.stringify([world.age.toFixed(6), balls, snow, Array.from(world.flakes.x.subarray(0, 20))]);
  }

  it('does not change what happens', () => {
    const at60 = after(60);
    expect(after(30)).toBe(at60);
    expect(after(144)).toBe(at60);
  });

  it('runs one step for every frame of a 60 Hz screen, however roughly the browser tells the time', () => {
    const world = makeWorld();
    const random = createRandom(4);
    for (let frame = 0; frame < 300; frame++) {
      const age = world.age;
      const shown = world.advance((15 + Math.floor(4 * random())) / 1000);
      expect(shown).toBeGreaterThan(0.999); // the step just run, not the one before
      expect(world.age - age).toBeCloseTo(STEP);
    }
  });

  it('draws between steps, and drops what a stall left over', () => {
    const world = makeWorld({ timeScale: 4 }); // a long frame then wants 24 steps
    expect(world.advance((STEP * 1.5) / 4)).toBeCloseTo(0.5);
    const age = world.age;
    world.advance(10);
    expect(world.age - age).toBeCloseTo(8 * STEP);
    world.advance(0);
    expect(world.age - age).toBeCloseTo(8 * STEP);
  });
});

describe('settings', () => {
  const ends: [string, number | boolean][] = [];
  for (const [key, spec] of Object.entries(SETTINGS)) {
    if (spec.type === 'number') ends.push([key, spec.min], [key, spec.max]);
    if (spec.type === 'boolean') ends.push([key, !spec.default]);
  }

  for (const [key, value] of ends) {
    it(`survives ${key} = ${value}`, () => {
      const world = makeWorld({ startDepth: 8, amount: 1, [key]: value });
      world.addSnowman(640, 1, 3, 1);
      world.addBall(200, 0, 12, 200, 0);
      play(world, 3, 4);
    });
  }

  for (const preset of PRESET_NAMES) {
    it(`survives the ${preset} preset`, () => {
      const world = makeWorld(resolveSettings(preset));
      play(world, 5, 10);
    });
  }

  it('can be changed while everything keeps going', () => {
    const world = makeWorld();
    world.addSnowman(640, 1, 3, 1);
    run(world, 2);
    world.setSettings(resolveSettings('wet-snow'));
    run(world, 2);
    expect(world.balls.list).toHaveLength(3);
    expectSane(world);
  });

  it('drops flakes, gusts and spray for a visitor who asks for less motion', () => {
    const world = makeWorld({ amount: 1 });
    run(world, 0.1);
    expect(world.flakes.count).toBeGreaterThan(0);
    world.reducedMotion = true;
    run(world, 0.1);
    expect(world.flakes.count).toBe(0);
    expect(world.settings.spray).toBe(0);
    world.setSettings({ ...world.settings, reducedMotion: 'ignore', spray: 1 });
    run(world, 0.1);
    expect(world.flakes.count).toBeGreaterThan(0);
  });
});

describe('the world', () => {
  it('rests when nothing is going on', () => {
    const world = makeWorld({ growth: 0 });
    world.addSnowman(640, 1, 3, 1);
    expect(world.resting).toBe(false);
    run(world, 5);
    expect(world.resting).toBe(true);
  });

  it('adds side by side when a place is taken, and says when there is no room', () => {
    const world = makeWorld();
    expect(world.addBall(640, 1, 14, 0, 0)).toBe(true);
    expect(world.addBall(640, 1, 14, 0, 0)).toBe(true);
    const [first, second] = world.balls.list;
    expect(Math.abs(first!.x - second!.x)).toBeGreaterThan(27);
    world.resize(20, 900, true);
    expect(world.addBall(10, null, 14, 0, 0)).toBe(false);
  });

  it('piles snow as if time had passed', () => {
    const world = makeWorld();
    world.pile(10);
    const box = world.scene.surfaces[1]!.field!;
    expect(Math.max(...box.depth)).toBeGreaterThan(40);
    expect(world.age).toBeCloseTo(600);
    expectSane(world);
  });

  it('clears away lying snow, balls and crumbs', () => {
    const world = makeWorld();
    world.pile(10);
    world.addSnowman(640, 1, 3, 1);
    world.clear();
    expect(totalSnow(world)).toBe(0);
    expect(world.balls.list).toHaveLength(0);
    expectSane(world);
  });

  it('lets the snow of a removed element fall', () => {
    const world = makeWorld({ startDepth: 20 });
    world.setSurfaces([]);
    expect(world.grains.count).toBeGreaterThan(0);
    expectSane(world);
    run(world, 3);
    expect(world.grains.count).toBe(0);
    expectSane(world);
  });

  it('lets it fall as the heap that it was, and not as a thin line', () => {
    const world = makeWorld({ startDepth: 30, growth: 0 });
    world.setSurfaces([]);
    const { count, y, area, kind } = world.grains;
    expect(Math.max(...y.subarray(0, count)) - Math.min(...y.subarray(0, count))).toBeGreaterThan(12);
    expect(kind.subarray(0, count).every((of) => of === GRAIN.fine)).toBe(true); // drawn as large as they are
    expect(Math.max(...area.subarray(0, count))).toBeLessThan(160);
    expectSane(world);
  });

  it('keeps the snow of a hidden element until it returns', () => {
    const world = makeWorld({ startDepth: 20, growth: 0 });
    const before = totalSnow(world);
    world.setSurfaces([{ ...BOX, width: 0, height: 0, active: false }]);
    run(world, 1);
    world.setSurfaces([BOX]);
    expect(totalSnow(world)).toBeCloseTo(before, 0);
  });

  it('keeps the amount of snow when an element changes width', () => {
    const world = makeWorld({ startDepth: 20, growth: 0 });
    const before = totalSnow(world);
    world.setSurfaces([{ ...BOX, width: 400 }]);
    expect(totalSnow(world)).toBeCloseTo(before, 0);
  });

  it('loses what leaves the bottom when there is no ground', () => {
    const world = makeWorld({ growth: 0 });
    world.resize(1300, 900, false);
    world.setSurfaces([]);
    world.addBall(100, null, 12, 0, 0);
    expect(world.balls.list).toHaveLength(0);
    world.setSurfaces([BOX]);
    world.addBall(640, 1, 12, 0, 0);
    world.setSurfaces([]);
    run(world, 2);
    expect(world.balls.list).toHaveLength(0);
    expectSane(world);
  });
});

describe('without a ground', () => {
  it('snow does not go round and round where an element sticks out past the side of the page', () => {
    const world = makeWorld({ growth: 0 });
    world.resize(1300, 900, false);
    world.setSurfaces([{ ...BOX, x: -15 }]);
    world.ledger.created += 4000 - addSnow(world.scene.surfaces[0]!, 5, 4000, 20);
    run(world, 20);
    expect(world.resting).toBe(true);
    expectSane(world);
  });
});

describe('a ball thrown at any speed', () => {
  it('and its pieces stay near the page', () => {
    for (const speed of [1e5, 1e308]) {
      const world = makeWorld({ airDrag: 0 });
      world.addBall(100, 0, 14, speed, speed);
      run(world, 0.1);
      expectSane(world);
      expect(Math.min(0, ...world.grains.y.subarray(0, world.grains.count))).toBeGreaterThan(-500);
    }
  });
});

describe('a target out of sight, which has no size', () => {
  it('keeps its snow and balls until it returns', () => {
    const world = makeWorld({ startDepth: 20, growth: 0 });
    world.addBall(100, 0, 12, 0, 0);
    const before = totalSnow(world);
    world.resize(0, 0, true);
    run(world, 1);
    world.resize(1300, 900, true);
    run(world, 1);
    expect(totalSnow(world)).toBeCloseTo(before, 6);
    expect(world.balls.list).toHaveLength(1);
    expectSane(world);
  });

  it('gets its first snow when it is first seen', () => {
    const world = new World(resolveSettings('claude-style', { startDepth: 20, amount: 0 }), 1);
    world.resize(0, 0, true);
    world.resize(1300, 900, true);
    expect(totalSnow(world)).toBeGreaterThan(1000);
    expectSane(world);
  });
});

describe('an element out of sight', () => {
  const HIDDEN = { ...BOX, active: false };

  function withSnowman(): World {
    const world = makeWorld({ startDepth: 20, growth: 0 });
    world.addSnowman(640, 1, 3, 1);
    world.addBall(500, 1, 12, 0, 0);
    run(world, 3);
    return world;
  }

  it('keeps the balls on it, frozen, and brings them back where it returns', () => {
    const world = withSnowman();
    const before = world.balls.list.map(({ id, x, y }) => ({ id, x, y }));
    world.setSurfaces([HIDDEN]);
    run(world, 5);
    expect(world.balls.list).toHaveLength(0);
    expect(world.resting).toBe(true);
    expectSane(world);

    world.setSurfaces([{ ...BOX, x: BOX.x + 30, y: BOX.y - 100 }]);
    run(world, 3);
    expect(world.balls.bonds).toHaveLength(2);
    expect(world.balls.list.map(({ id }) => id)).toEqual(before.map(({ id }) => id));
    world.balls.list.forEach((ball, index) => {
      expect(Math.abs(ball.x - before[index]!.x - 30)).toBeLessThan(1);
      expect(Math.abs(ball.y - before[index]!.y + 100)).toBeLessThan(1);
    });
    expect(world.events.filter((event) => event.type === 'break')).toHaveLength(0);
    expectSane(world);
  });

  it('is covered when it comes into sight, once', () => {
    const world = makeWorld({ growth: 0 });
    const lying = () => totalArea(world.scene.surfaces[1]!.field!);
    const show = (active: boolean) => world.setSurfaces([{ ...BOX, active }]);
    show(false);
    world.cover(30);
    expect(lying()).toBe(0);
    show(true);
    expect(lying()).toBeGreaterThan(30 * BOX.width * 0.7);
    world.clear();
    show(false);
    show(true);
    expect(lying()).toBe(0);
    expectSane(world);
  });

  it('has room for snow while it waits below the ground, in a box that scrolls', () => {
    const world = makeWorld({ growth: 0 });
    world.setSurfaces([{ ...BOX, y: 1200 }]);
    world.cover(30);
    expect(totalArea(world.scene.surfaces[1]!.field!)).toBeGreaterThan(30 * BOX.width * 0.7);
  });

  it('leaves the stack in the hand alone, and lets a ball in the air fall', () => {
    const world = withSnowman();
    const [bottom] = world.balls.list;
    world.addBall(800, 1, 12, 0, -300);
    world.balls.grab(bottom!, bottom!.x, bottom!.y);
    world.setSurfaces([HIDDEN]);
    expect(world.balls.list).toHaveLength(4);
    expect(world.balls.bonds).toHaveLength(2);
    run(world, 1);
    expectSane(world);
  });

  it('takes its snow and balls along when it is removed or cleared', () => {
    for (const end of [(world: World) => world.setSurfaces([]), (world: World) => world.clear()]) {
      const world = withSnowman();
      world.setSurfaces([HIDDEN]);
      end(world);
      expect(world.balls.waiting.size).toBe(0);
      const ground = world.scene.surfaces[0]!.field!;
      expect(totalSnow(world)).toBe(totalArea(ground));
      expectSane(world);
    }
  });

  it('does not keep the world awake', () => {
    const world = makeWorld({ growth: 0, startDepth: 20 });
    world.setSurfaces([HIDDEN]);
    run(world, 5);
    expect(world.scene.surfaces[1]!.field!.awake).toBe(true);
    expect(world.resting).toBe(true);
  });
});

describe('an element that opens from nothing', () => {
  const at = (width: number): SurfaceSpec => {
    const share = width / BOX.width;
    return { ...BOX, x: 648 - width / 2, width, height: 100 * share, radius: 20 * share, active: width > 0 };
  };
  const middleDepth = (world: World) => {
    const { depth } = world.scene.surfaces[1]!.field!;
    return depth[Math.floor(depth.length / 2)]!;
  };

  function open(seconds: number, world = makeWorld({ startDepth: 20, growth: 0 })): World {
    world.setSurfaces([]);
    world.clear(); // or the snow of the box that was there falls on it too
    const frames = seconds * 60;
    for (let frame = 0; frame <= frames; frame++) {
      world.setSurfaces([at((BOX.width * frame) / frames)]);
      world.step();
    }
    return world;
  }

  it.each([0.2, 1, 6])('has its starting snow in the end, opening in %d s', (seconds) => {
    const world = open(seconds);
    expect(middleDepth(world)).toBeCloseTo(20, 0);
    expectSane(world);
  });

  it('gets no more once it has its size', () => {
    const world = open(0.2);
    run(world, 2);
    const before = totalSnow(world);
    world.setSurfaces([{ ...BOX, width: BOX.width + 200 }]);
    expect(totalSnow(world)).toBeCloseTo(before, 0);
  });
});

describe('long waits', () => {
  it('drifts nothing where no snow can lie', () => {
    const world = makeWorld({ storm: 1, wind: 100, groundDepth: 0 });
    run(world, 120);
    expect(Math.max(...world.scene.surfaces[0]!.field!.depth)).toBeLessThan(5);
    expectSane(world);
  });

  it('does not build a tower in the lee of a box, however long the storm lasts', LONG, () => {
    const world = makeWorld({ storm: 1, wind: 100 });
    world.pile(30);
    run(world, 180);
    const ground = world.scene.surfaces[0]!.field!;
    expect(Math.max(...ground.depth)).toBeLessThan(1.5 * Math.max(...ground.cap));
  });

  it('grows while resting as it would step by step, without waking a ball', () => {
    const stepped = makeWorld({ growth: 4 });
    const rested = makeWorld({ growth: 4 });
    for (const world of [stepped, rested]) {
      world.addBall(200, 0, 12, 0, 0);
      run(world, 30);
    }
    expect(rested.balls.list[0]!.asleep).toBe(true);
    run(stepped, 20);
    for (let second = 0; second < 20; second++) rested.rest(1);
    expect(rested.balls.list[0]!.asleep).toBe(true);
    const lying = (world: World) => totalSnow(world);
    expect(lying(rested) / lying(stepped)).toBeCloseTo(1, 2);
    expect(rested.age).toBeCloseTo(stepped.age);
  });

  it('makes up for an hour out of sight much as if it had piled up minute by minute', () => {
    const [unseen, piled] = [makeWorld(), makeWorld()];
    unseen.catchUp(3600);
    piled.pile(60);
    expect(totalSnow(unseen) / totalSnow(piled)).toBeCloseTo(1, 1);
    expect(unseen.age).toBeCloseTo(piled.age);
    expectSane(unseen);
  });

  it('lays the starting snow on an element that was hidden when the snow began', () => {
    const world = makeWorld({ startDepth: 20 });
    const [box] = world.scene.surfaces.slice(1);
    const tab: SurfaceSpec = { id: 2, x: 0, y: 0, width: 0, height: 0, radius: 0, kind: 'surface', active: false };
    const spec = { id: 1, x: box!.x, y: box!.y, width: box!.width, height: box!.height, radius: box!.radius };
    const shown = { ...spec, kind: 'surface' as const, active: true };
    world.setSurfaces([shown, tab]);
    world.setSurfaces([shown, { ...tab, x: 100, y: 700, width: 300, height: 50, active: true }]);
    expect(Math.max(...world.scene.surfaces.at(-1)!.field!.depth)).toBeCloseTo(20);
  });
});
