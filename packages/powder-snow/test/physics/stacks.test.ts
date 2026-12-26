/** Stacks of every shape stand, get carried, and never vanish (architecture, sections 3.4 and 4.6). */
import { describe, expect, it } from 'vitest';
import { heightOf, lyingOn } from '../../src/geometry';
import type { Ball } from '../../src/model';
import { PRESET_NAMES } from '../../src/settings/presets';
import { resolveSettings } from '../../src/settings/resolve';
import { World } from '../../src/world';
import { hand, makeWorld, run, totalSnow } from '../helpers';
import { ball, GROUND, laySnow } from './scenes';

const BOX = 1;
const BOX_TOP = 400;
const DEPTH = 14;

function snowed(changes = {}): World {
  const world = makeWorld({ growth: 0, ...changes });
  laySnow(
    world,
    BOX,
    () => DEPTH,
    () => 0,
  );
  return world;
}

function standing(): { world: World; balls: [Ball, Ball, Ball] } {
  const world = snowed();
  world.addSnowman(640, BOX, 3, 1);
  run(world, 2);
  return { world, balls: [...world.balls.list] as Ball[] as [Ball, Ball, Ball] };
}

/** Degrees `upper` stands from straight above `lower`, clockwise. */
function lean(upper: Ball, lower: Ball): number {
  return (Math.atan2(upper.x - lower.x, lower.y - upper.y) * 180) / Math.PI;
}

const breaks = (world: World) => world.events.filter((event) => event.type === 'break');
const snowIn = (balls: readonly Ball[]) => balls.reduce((sum, one) => sum + one.area, 0);

/** Sets balls of these sizes on each other, one after another, and returns them half a second after they must sleep. */
function build(radii: number[]): { world: World; balls: Ball[]; set: number } {
  const world = snowed({ maxStack: 12 });
  const balls: Ball[] = [];
  let top = BOX_TOP - DEPTH;
  for (const radius of radii) {
    if (balls.length > 0) run(world, 1.2);
    const under = balls.at(-1);
    if (under) top = under.y - under.radius;
    balls.push(ball(world, 640, top - radius - 1, radius));
  }
  const set = snowIn(balls);
  run(world, 1.5);
  return { world, balls, set };
}

describe('a stack set down ball by ball', () => {
  it.each([
    [14, 14],
    [14, 17],
    [18, 22],
    [24, 14],
  ])('of a %i px ball under one of %i px is soon asleep and sheds nothing', (low, up) => {
    const { world, balls, set } = build([low, up]);
    expect(world.balls.bonds).toHaveLength(1);
    expect(balls.every((one) => one.asleep)).toBe(true);
    expect(snowIn(balls)).toBeGreaterThan(0.999 * set);
    expect(breaks(world)).toHaveLength(0);
  });

  it.each([
    [8, 24],
    [10, 20],
    [14, 21],
    [18, 27],
    [18, 31.5],
  ])(
    'does not stand with a %i px ball under one of %i px: that one tumbles off, and neither is flung away',
    (low, up) => {
      const { world, balls } = build([low, up]);
      run(world, 2);
      expect(world.balls.bonds).toHaveLength(0);
      expect(balls[1]!.level).toBe(1);
      for (const one of balls) expect(Math.abs(one.x - 640)).toBeLessThan(120);
      expect(breaks(world)).toHaveLength(0);
    },
  );

  it.each([4, 7, 12])('of %i equal balls is soon asleep and sheds nothing', (count) => {
    const { world, balls, set } = build(Array.from({ length: count }, () => 14));
    expect(world.balls.bonds).toHaveLength(count - 1);
    expect(balls.every((one) => one.asleep)).toBe(true);
    expect(snowIn(balls)).toBeGreaterThan(0.999 * set);
    expect(breaks(world)).toHaveLength(0);
  });
});

it.each([5, 10, 15, 20])('a ball set down %i degrees off the top is not drawn to it', (degrees) => {
  const world = snowed();
  const low = ball(world, 640, BOX_TOP - DEPTH - 18, 18);
  run(world, 1.5);
  const turned = low.angle;
  const angle = (degrees * Math.PI) / 180;
  const up = ball(world, low.x + Math.sin(angle) * 33, low.y - Math.cos(angle) * 33, 14);
  let fastest = 0;
  for (let step = 0; step < 180; step++) {
    world.step();
    if (world.balls.bonds.length > 0) fastest = Math.max(fastest, Math.abs(up.x - up.previousX) * 60);
  }
  expect(lean(up, low)).toBeGreaterThan(degrees - 5);
  expect(lean(up, low)).toBeLessThan(degrees + 1);
  expect(fastest).toBeLessThan(20);
  expect(low.angle).toBeGreaterThan(turned); // it feels the weight on that side
});

describe('a page or box that gets narrower', () => {
  function open(preset: (typeof PRESET_NAMES)[number]) {
    // Without drifting snow, which in a wind keeps coming and going past the ends and is booked as it goes.
    const world = new World(resolveSettings(preset, { amount: 0, drift: 0 }), 1);
    const fit = (width: number, box: number) => {
      world.view = { x: 0, y: 0, width, height: 900 };
      world.resize(width, 900, true);
      const shape = { x: 320, y: BOX_TOP, width: box, height: 100, radius: 20 };
      world.setSurfaces([{ id: BOX, kind: 'surface', active: true, ...shape }]);
    };
    fit(1300, 600);
    return { world, fit };
  }

  function isSound(world: World): boolean {
    return (
      world.balls.list.every((one) => Number.isFinite(one.x + one.y + one.vx + one.vy + one.angle)) &&
      world.scene.surfaces.every((surface) => !surface.field || surface.field.depth.every(Number.isFinite))
    );
  }

  for (const preset of PRESET_NAMES) {
    it(`pushes a snowman at its side back in, whole or in pieces (${preset})`, () => {
      for (const past of [5, 20, 60, 150]) {
        const { world, fit } = open(preset);
        world.addSnowman(1140, 0, 3, 1);
        run(world, 1);
        const { lost } = world.ledger;
        fit(1140 - past, 600);
        run(world, 1);
        expect(isSound(world)).toBe(true);
        expect(world.balls.list).toHaveLength(3);
        expect(world.balls.list.every((one) => one.x + one.radius < 1141 - past)).toBe(true);
        expect(world.ledger.lost).toBe(lost);
      }
    });

    it(`lets what stood past the end of a box fall (${preset})`, () => {
      for (const past of [5, 60]) {
        const { world, fit } = open(preset);
        world.addSnowman(800, BOX, 3, 1);
        run(world, 1);
        const { lost } = world.ledger;
        fit(1300, 480 - past);
        run(world, 1);
        expect(isSound(world)).toBe(true);
        expect(world.balls.list.length + breaks(world).length).toBe(3);
        expect(world.ledger.lost).toBe(lost);
      }
    });
  }

  it('leaves a ball on the box where it lies in the snow, at any place and new width', () => {
    for (const width of [595, 540, 450, 900]) {
      for (let x = 390; x <= 600; x += 30) {
        const { world, fit } = open('claude-style');
        world.setSettings(resolveSettings('claude-style', { amount: 0, growth: 0 }));
        world.cover(40);
        const one = ball(world, x, BOX_TOP - 70, 14);
        run(world, 3);
        const { y } = one;
        fit(1300, width);
        run(world, 3);
        expect(Math.abs(one.y - y)).toBeLessThan(2);
        expect(one.asleep).toBe(true);
      }
    }
  });

  // In one go as a phone is turned, and in small steps as a window is dragged: each step alone changes little.
  it.each([
    ['claude-style', 454],
    ['claude-style', 8],
    ['realistic', 454],
    ['realistic', 8],
  ] as const)('does not wall in many balls, but lifts them with the snow (%s, %i px at a time)', (preset, step) => {
    for (const [count, depth] of [
      [6, 18],
      [8, 18],
      [8, 40],
    ] as const) {
      const world = new World(resolveSettings(preset, { amount: 0, growth: 0, drift: 0 }), 1);
      world.resize(844, GROUND, true);
      laySnow(
        world,
        0,
        () => depth,
        () => 0,
      );
      const balls = Array.from({ length: count }, (_, i) => ball(world, 30 + i * 46, GROUND - depth - 15, 14));
      run(world, 2);
      const field = world.scene.surfaces[0]!.field!;
      const all = totalSnow(world);
      const before = balls.map(({ y }) => y);
      const even = depth * (844 / 390);
      let highest = 0;
      for (let width = 844; width > 390;) {
        width = Math.max(390, width - step);
        world.resize(width, GROUND, true);
        highest = Math.max(highest, ...field.depth);
        world.step();
      }
      balls.forEach((one, i) => {
        const column = Math.floor((one.x - field.start) / 3);
        expect(before[i]! - one.y).toBeGreaterThan(2);
        expect(lyingOn(field, column)).toBeLessThan(1);
        expect(heightOf(field, column) - (GROUND - one.y - one.radius)).toBeLessThan(5);
      });
      // A bank at the new side may still slide down now, but nothing stands up again.
      run(world, 3);
      expect(Math.max(highest, ...field.depth)).toBeLessThan(2.2 * even);
      expect(totalSnow(world)).toBeCloseTo(all, 4);
    }
  });

  /** Eight things in a row on the ground or a box, the third a snowman and the sixth a ball on an older one's top. */
  function row(preset: (typeof PRESET_NAMES)[number], on: number) {
    const world = new World(resolveSettings(preset, { amount: 0, growth: 0, drift: 0 }), 1);
    const fit = (width: number) => {
      world.resize(width, GROUND, true);
      const shape = { x: 0, y: BOX_TOP, width, height: 100, radius: 0 };
      world.setSurfaces(on === BOX ? [{ id: BOX, kind: 'surface', active: true, ...shape }] : []);
    };
    fit(844);
    laySnow(
      world,
      on,
      () => 18,
      () => 0,
    );
    const top = (on === BOX ? BOX_TOP : GROUND) - 18;
    const bases: Ball[] = [];
    for (let i = 0; i < 8; i++) {
      const x = 30 + i * 46;
      if (i === 5) ball(world, x, top - 40, 11);
      if (i === 2) {
        world.addSnowman(x, on, 3, 0.6);
        bases.push(world.balls.list.at(-3)!);
      } else bases.push(ball(world, x, top - 15, 14));
    }
    run(world, 3);
    return { world, fit, bases, under: (one: Ball) => top + 18 - one.y - one.radius };
  }

  function change(fit: (width: number) => void, world: World, from: number, to: number, step: number): void {
    for (let width = from; width !== to;) {
      width += Math.sign(to - width) * Math.min(step, Math.abs(to - width));
      fit(width);
      world.step();
    }
  }

  for (const preset of ['claude-style', 'realistic'] as const) {
    for (const on of [0, BOX]) {
      it.each([454, 8])(`lifts stacks as high as the balls beside them (${preset}, surface ${on}, %i px)`, (step) => {
        const { world, fit, bases, under } = row(preset, on);
        const joints = world.balls.bonds.length;
        expect(joints).toBe(3);
        const before = bases.map(under);
        change(fit, world, 844, 390, step);
        let fastest = 0;
        for (let i = 0; i < 120; i++) {
          world.step();
          // The one at the end may be pushed about by the bank there.
          for (const one of bases.slice(0, 7)) fastest = Math.max(fastest, Math.abs(one.vy));
        }
        const rise = bases.map((one, i) => under(one) - before[i]!);
        for (const i of [2, 5]) expect(Math.abs(rise[i]! - (rise[i - 1]! + rise[i + 1]!) / 2)).toBeLessThan(4);
        expect(rise[2]).toBeGreaterThan(5);
        expect(fastest).toBeLessThan(60);
        expect(world.balls.bonds).toHaveLength(joints);
      });
    }
  }

  it('lifts balls that lie loose on others along with them', () => {
    const { world, fit, bases } = row('bouncy', 0);
    const [low, next] = [bases[3]!, bases[4]!];
    next.x = next.previousX = low.x + 30;
    const loose = ball(world, (low.x + next.x) / 2, low.y - 28, 14);
    run(world, 1);
    expect(world.balls.bonds).toHaveLength(0);
    const apart = low.y - loose.y;
    fit(390);
    expect(Math.abs(low.y - loose.y - apart)).toBeLessThan(3);
  });

  it('does not move a snowman that is held by its base', () => {
    const { world, fit, bases } = row('claude-style', 0);
    const held = bases[2]!;
    const mouse = hand(world);
    mouse.move(held.x, held.y, 0);
    expect(mouse.press()).toBe(true);
    run(world, 0.2);
    const { y } = held;
    fit(390);
    expect(held.y).toBe(y);
  });

  it.each([
    ['head', 2],
    ['middle', 1],
  ])('lets the hand lift a snowman held by its %s out of snow that got deeper', (_part, above) => {
    const { world, fit, bases } = row('claude-style', 0);
    const base = world.balls.list.indexOf(bases[2]! as (typeof world.balls.list)[number]);
    const held = world.balls.list[base + above]!;
    const mouse = hand(world);
    mouse.move(held.x, held.y, 0);
    expect(mouse.press()).toBe(true);
    run(world, 0.5);
    const start = held.y;
    fit(390);
    expect(held.y).toBe(start);
    let last = start;
    let furthest = 0;
    for (let i = 0; i < 60; i++) {
      world.step();
      furthest = Math.max(furthest, Math.abs(held.y - last));
      last = held.y;
    }
    // Up by as much as the snow has risen, but nowhere in one go.
    expect(start - held.y).toBeGreaterThan(10);
    expect(furthest).toBeLessThan(3);
    expect(world.balls.bonds).toHaveLength(3);
  });

  it('puts no snow on the head of a snowman', () => {
    const { world, fit } = open('claude-style');
    world.cover(30);
    world.addSnowman(500, BOX, 3, 1);
    run(world, 2);
    fit(1300, 400);
    const { field } = world.scene.surfaces.find(({ id }) => id === BOX)!;
    for (let column = 0; column < field!.columns; column++) expect(lyingOn(field!, column)).toBe(0);
  });

  it('keeps balls on a card that moves along with the page', () => {
    const { world } = open('claude-style');
    const card = (x: number, width: number) =>
      world.setSurfaces([{ id: BOX, kind: 'surface', active: true, x, y: BOX_TOP, width, height: 100, radius: 20 }]);
    card(322, 656);
    for (const x of [400, 650, 900]) world.addSnowman(x, BOX, 3, 1);
    run(world, 2);
    world.resize(390, 900, true);
    card(16, 358);
    run(world, 3);
    expect(world.balls.list.map(({ support }) => support)).toEqual(Array(9).fill(BOX));
    expect(world.balls.bonds).toHaveLength(6);
    expect(world.balls.list[0]!.x).toBeCloseTo(400 - 322 + 16, 0);
  });

  it('brings back a snowman that was out of sight meanwhile inside the page', () => {
    const { world } = open('claude-style');
    const box = (width: number, active: boolean) =>
      world.setSurfaces([{ id: BOX, kind: 'surface', active, x: 0, y: BOX_TOP, width, height: 100, radius: 20 }]);
    box(1200, true);
    world.addSnowman(1100, BOX, 3, 1);
    run(world, 1);
    box(1200, false);
    world.resize(800, 900, true);
    run(world, 1);
    box(600, true);
    run(world, 3);
    expect(world.balls.list.length + breaks(world).length).toBe(3);
    expect(world.balls.list.every((one) => one.x + one.radius < 801)).toBe(true);
    expect(world.ledger.lost).toBe(0);
  });

  it('moves two snowmen in without pushing one into the other', () => {
    const { world, fit } = open('claude-style');
    world.addSnowman(1200, 0, 3, 1);
    world.addSnowman(1100, 0, 3, 1);
    run(world, 1);
    fit(1000, 600);
    run(world, 2);
    const [first, second] = [world.balls.list[0]!, world.balls.list[3]!];
    expect(first.x - second.x).toBeGreaterThan(first.radius + second.radius - 1);
    expect(world.balls.bonds).toHaveLength(4);
  });
});

it('a snowman of snow that does not stick is three balls that fall apart', () => {
  const world = makeWorld({ growth: 0, stickiness: 0, toughness: 5 });
  world.addSnowman(640, 0, 3, 1);
  run(world, 3);
  expect(world.balls.list).toHaveLength(3);
  expect(world.balls.bonds).toHaveLength(0);
  expect(world.balls.list.every((one) => one.level === 1)).toBe(true);
});

describe('a snowman in the hand', () => {
  for (const [index, name] of ['base', 'middle', 'head'].entries()) {
    it(`held by its ${name} is where the pointer is, never overshoots, and hangs straight`, () => {
      for (const seconds of [0, 0.15, 0.4]) {
        const { world, balls } = standing();
        const held = balls[index]!;
        const mouse = hand(world);
        mouse.move(held.x, held.y, 0);
        expect(mouse.press()).toBe(true);
        run(world, 0.2);
        const [x, y] = [held.x, held.y - 120];
        mouse.move(x, y, 0.5);
        run(world, 1);
        expect(Math.hypot(held.x - x, held.y - y)).toBeLessThan(3);

        mouse.move(x + 100, y, seconds);
        for (let step = 0; step < 120; step++) {
          world.step();
          expect(held.x - x - 100).toBeLessThan(3);
        }
        expect(Math.abs(lean(balls[1], balls[0]))).toBeLessThan(5);
        expect(Math.abs(lean(balls[2], balls[1]))).toBeLessThan(5);

        mouse.move(x + 100, y + 118, 0.8);
        run(world, 0.3);
        mouse.release();
        run(world, 2);
        expect(world.balls.bonds).toHaveLength(2);
        expect(Math.abs(lean(balls[2], balls[0]))).toBeLessThan(5);
        expect((balls[0] as Ball & { foot: unknown }).foot).not.toBeNull(); // it stands as a fresh one does
      }
    });
  }

  it('held by its head swings after a move', () => {
    const { world, balls } = standing();
    const mouse = hand(world);
    mouse.move(balls[2].x, balls[2].y, 0);
    mouse.press();
    mouse.move(balls[2].x, balls[2].y - 120, 0.5);
    run(world, 0.5);
    mouse.move(balls[2].x + 150, balls[2].y, 0.4);
    let furthest = 0;
    for (let step = 0; step < 60; step++) {
      world.step();
      furthest = Math.min(furthest, lean(balls[2], balls[0]));
    }
    expect(furthest).toBeLessThan(-5);
  });
});

describe('a pointer that passes through a snowman', () => {
  for (const [index, name] of ['base', 'middle', 'head'].entries()) {
    it(`at 150 px/s across its ${name} makes it lean and come back`, () => {
      const { world, balls } = standing();
      const { x, y } = balls[index]!;
      const mouse = hand(world);
      mouse.move(x - 150, y, 0);
      run(world, 0.3);
      let furthest = 0;
      for (let step = 1; step <= 240; step++) {
        if (step <= 120) mouse.move(x - 150 + 2.5 * step, y, 1 / 60);
        else world.step();
        furthest = Math.max(furthest, Math.abs(lean(balls[2], balls[0])));
      }
      expect(furthest).toBeGreaterThan(1);
      expect(furthest).toBeLessThan(6);
      expect(Math.abs(lean(balls[2], balls[0]))).toBeLessThan(1);
    });
  }

  it('at 50 px/s does not topple it either', () => {
    for (const index of [0, 1, 2]) {
      const { world, balls } = standing();
      const { x, y } = balls[index]!;
      const mouse = hand(world);
      mouse.move(x - 60, y, 0);
      run(world, 0.3);
      mouse.move(x + 60, y, 2.4);
      run(world, 1);
      expect(Math.abs(lean(balls[2], balls[0]))).toBeLessThan(2);
    }
  });
});

describe('one ball too many', () => {
  function four(): World {
    const world = snowed();
    for (const x of [420, 520, 620, 720]) world.addSnowman(x, BOX, 3, 1);
    run(world, 1);
    return world;
  }

  it('takes the head of the oldest snowman when nothing lies loose, and keeps the new ball', () => {
    const world = four();
    const [, , head] = world.balls.list;
    world.addBall(860, BOX, 14, 0, 0);
    const added = world.balls.list.at(-1)!;
    run(world, 0.5);
    expect(world.balls.list).toHaveLength(12);
    expect(world.balls.list).not.toContain(head);
    expect(world.balls.list).toContain(added);
  });

  it('takes a loose ball when there is one', () => {
    const world = snowed({ maxBalls: 4 });
    world.addSnowman(640, BOX, 3, 1);
    world.addBall(420, BOX, 14, 0, 0);
    const loose = world.balls.list.at(-1)!;
    world.addBall(860, BOX, 14, 0, 0);
    run(world, 0.5);
    expect(world.balls.list).not.toContain(loose);
    expect(world.balls.bonds).toHaveLength(2);
  });
});

it('no ball of a loose heap breaks for lying high', () => {
  for (let seed = 1; seed <= 5; seed++) {
    let state = seed * 97;
    const next = () => (state = (state * 16807) % 2147483647) / 2147483647;
    const world = snowed();
    for (let i = 0; i < 12; i++) ball(world, 610 + next() * 60, 340 - i * 22, 8 + next() * 8);
    run(world, 8);
    expect(breaks(world).filter((event) => event.type === 'break' && event.reason !== 'impact')).toHaveLength(0);
  }
});

it('a ball exactly on top of a full stack rolls off', () => {
  const { world, balls } = standing();
  const extra = ball(world, balls[2].x, balls[2].y - balls[2].radius - 15, 14);
  run(world, 2);
  expect(world.balls.list).toContain(extra);
  expect(extra.y).toBeGreaterThan(balls[1].y);
  expect(world.balls.bonds).toHaveLength(2);
});

it('a lower limit for stacks takes the top off without breaking it', () => {
  const { world, balls } = standing();
  world.setSettings({ ...world.settings, maxStack: 2 });
  run(world, 3);
  expect(world.balls.list).toHaveLength(3);
  expect(world.balls.bonds).toHaveLength(1);
  expect(balls[2].y).toBeGreaterThan(balls[1].y);
  expect(breaks(world)).toHaveLength(0);
});

describe('a pointer that passes slowly over a snowman', () => {
  it.each([
    ['the page', 10, {}],
    ['the page', 20, {}],
    ['the page', 60, {}],
    ['the moon', 15, { gravity: 0.17 }],
    ['the moon', 60, { gravity: 0.17 }],
  ])('makes it lean and leaves it standing: on %s, touched at %i px/s', (_where, pace, changes) => {
    for (const touched of [1, 2]) {
      const world = snowed(changes);
      world.addSnowman(640, BOX, 3, 1);
      run(world, 3);
      const target = world.balls.list[touched]!;
      const mouse = hand(world);
      mouse.move(target.x - 30, target.y, 0);
      mouse.move(target.x + 30, target.y, 60 / pace);
      run(world, 3);
      expect(world.balls.bonds).toHaveLength(2);
      const [low, , high] = world.balls.list as Ball[] as [Ball, Ball, Ball];
      expect(Math.abs(lean(high, low))).toBeLessThan(8);
    }
  });
});
