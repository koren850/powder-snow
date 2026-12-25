/** Stacks, snowmen, breaking and sleeping (architecture, sections 4.3, 4.6 and 4.7). */
import { describe, expect, it } from 'vitest';
import type { Ball } from '../../src/model';
import type { World } from '../../src/world';
import { hand, makeWorld, run, totalSnow } from '../helpers';
import { ball, GROUND, laySnow, speed, surface } from './scenes';

const STILL = { growth: 0 };

function flat(world: World): void {
  laySnow(
    world,
    0,
    () => 12,
    () => 8,
  );
  laySnow(
    world,
    1,
    () => 12,
    () => 8,
  );
}

function conserved(world: World): void {
  expect(Math.abs(totalSnow(world) - (world.ledger.created - world.ledger.lost))).toBeLessThan(1);
}

/** A ball of radius 14 on flat snow, and a 10 px one placed `degrees` off its top. */
function placed(degrees: number) {
  const world = makeWorld(STILL);
  flat(world);
  const lower = ball(world, 640, 388 - 14 + 1, 14);
  run(world, 1);
  const angle = (degrees * Math.PI) / 180;
  const upper = ball(world, lower.x + Math.sin(angle) * 24, lower.y - Math.cos(angle) * 24, 10);
  run(world, 4);
  const lean = Math.abs((Math.atan2(upper.x - lower.x, lower.y - upper.y) * 180) / Math.PI);
  return { world, lower, upper, lean };
}

describe('a snowman', () => {
  for (const [count, size] of [
    [2, 1],
    [3, 1],
    [3, 1.4],
    [5, 1],
    [8, 1],
    [12, 0.9],
  ] as const) {
    it(`of ${count} balls (size ${size}) stands still for a minute`, () => {
      const world = makeWorld({ ...STILL, maxStack: 12 });
      flat(world);
      expect(world.addSnowman(640, 0, count, size)).toBe(true);
      run(world, 2);
      const top = world.balls.list.at(-1)!;
      const { x, y } = top;
      let fastest = 0;
      for (let second = 0; second < 60; second++) {
        world.balls.wakeAll();
        run(world, 1);
        fastest = Math.max(fastest, ...world.balls.list.map(speed));
      }
      expect(world.balls.list).toHaveLength(count);
      expect(Math.hypot(top.x - x, top.y - y)).toBeLessThan(1);
      expect(fastest).toBeLessThan(6);
      expect(top.level).toBe(count);
      conserved(world);
    });
  }

  it('is announced once, when the third ball first freezes on', () => {
    const world = makeWorld(STILL);
    world.addSnowman(640, 1, 3, 1);
    run(world, 3);
    expect(world.events.filter((event) => event.type === 'snowman')).toHaveLength(1);
  });

  it('has a base that rests on a flat stretch and sits a little way into loose snow', () => {
    const world = makeWorld(STILL);
    laySnow(
      world,
      0,
      () => 20,
      () => 0,
    );
    world.addSnowman(640, 0, 3, 1);
    run(world, 3);
    const base = world.balls.list[0]!;
    const bottom = base.y + base.radius * 0.86;
    expect(bottom - (GROUND - 20)).toBeGreaterThan(0.5);
    expect(bottom - (GROUND - 20)).toBeLessThan(4);
    const field = surface(world, 0).field!;
    const pressed = [...field.depth].filter((depth, column) => {
      const near = Math.abs(field.start + (column + 0.5) * 3 - base.x) < base.radius / 2;
      return near && Math.abs(GROUND - depth - bottom) < 0.6;
    });
    expect(pressed.length).toBeGreaterThanOrEqual(5);
  });
});

describe('a ball put on another', () => {
  for (const degrees of [0, 5, 10, 15, 20]) {
    it(`${degrees}° off the top stays there, pressed up by a few degrees at most`, () => {
      const { world, lean } = placed(degrees);
      expect(world.balls.bonds).toHaveLength(1);
      expect(lean).toBeLessThan(degrees + 1);
      expect(lean).toBeGreaterThan(degrees - 6);
    });
  }

  for (const degrees of [45, 60]) {
    it(`${degrees}° off the top falls off`, () => {
      const { world, upper, lower } = placed(degrees);
      expect(world.balls.bonds).toHaveLength(0);
      expect(upper.y).toBeGreaterThan(lower.y - 10);
    });
  }

  it('beyond the highest allowed stack rolls off it whole', () => {
    const world = makeWorld({ ...STILL, maxStack: 2 });
    flat(world);
    world.addSnowman(640, 1, 2, 1);
    run(world, 1);
    const [, head] = world.balls.list as Ball[] as [Ball, Ball];
    const extra = ball(world, head.x, head.y - head.radius - 8, 8);
    run(world, 3);
    expect(world.balls.list).toHaveLength(3);
    expect(world.balls.bonds).toHaveLength(1);
    expect(extra.y).toBeGreaterThan(head.y);
    expect(world.events.filter((event) => event.type === 'break')).toHaveLength(0);
    conserved(world);
  });
});

describe('breaking', () => {
  /** How many balls are left after one falls `height` px onto the pressed box. */
  function drop(radius: number, height: number): number {
    const world = makeWorld(STILL);
    ball(world, 640, 400 - radius - height, radius);
    run(world, 2);
    conserved(world);
    return world.balls.list.length;
  }

  it('happens after a fall that is too hard, not a gentle one', () => {
    expect(drop(14, 20)).toBe(1);
    expect(drop(14, 50)).toBe(1);
    expect(drop(14, 150)).toBe(0);
    expect(drop(20, 40)).toBe(1);
  });

  it('leaves a low mound with all of the snow', () => {
    const world = makeWorld(STILL);
    ball(world, 640, 150, 20);
    run(world, 9); // its lumps lie for a few seconds before they slump
    expect(world.balls.list).toHaveLength(0);
    expect(world.grains.count).toBe(0);
    conserved(world);
    const depth = surface(world, 1).field!.depth;
    const peak = Math.max(...depth);
    expect(peak).toBeGreaterThan(1);
    // 3770 px² of snow: no taller than the ball was wide.
    expect(peak).toBeLessThan(40);
    for (let column = 0; column + 2 < depth.length; column++) {
      const sharpness = depth[column + 1]! - (depth[column]! + depth[column + 2]!) / 2;
      expect(sharpness).toBeLessThan(1);
    }
  });

  it('happens to the oldest ball when there are too many', () => {
    const world = makeWorld({ ...STILL, maxBalls: 3 });
    const oldest = ball(world, 100, GROUND - 10, 10);
    for (let i = 1; i < 4; i++) ball(world, 100 + i * 60, GROUND - 10, 10);
    run(world, 1);
    expect(world.balls.list).toHaveLength(3);
    expect(world.balls.list).not.toContain(oldest);
    conserved(world);
  });

  it('happens to a ball that outgrows the largest size', () => {
    const world = makeWorld({ ...STILL, maxRadius: 16 });
    ball(world, 100, GROUND - 20, 20);
    world.step();
    expect(world.balls.list).toHaveLength(0);
    expect(world.events).toContainEqual(expect.objectContaining({ reason: 'size' }));
  });
});

describe('a carried snowman', () => {
  function lift() {
    const world = makeWorld(STILL);
    world.addSnowman(640, 1, 2, 1);
    run(world, 1);
    const base = world.balls.list[0]!;
    const mouse = hand(world);
    mouse.move(base.x, base.y, 0);
    expect(mouse.press()).toBe(true);
    mouse.move(base.x, 200, 1.5);
    return { world, mouse, base };
  }

  it('holds together when carried gently', () => {
    const { world, mouse, base } = lift();
    mouse.move(base.x + 150, 200, 1.5);
    expect(world.balls.bonds).toHaveLength(1);
  });

  it('comes apart when jerked', () => {
    const { world, mouse, base } = lift();
    for (let shake = 0; shake < 4; shake++) {
      mouse.move(base.x + 200, 200, 0.08);
      mouse.move(base.x - 200, 200, 0.08);
    }
    expect(world.balls.bonds).toHaveLength(0);
  });
});

describe('sleeping balls', () => {
  function asleep(changes = {}) {
    const world = makeWorld({ ...STILL, ...changes });
    flat(world);
    world.addSnowman(640, 1, 3, 1);
    run(world, 3);
    expect(world.balls.list.every((one) => one.asleep)).toBe(true);
    return world;
  }

  it('move with their element without gaining speed', () => {
    const world = asleep();
    const before = world.balls.list.map((one) => ({ x: one.x, y: one.y }));
    const { x, y, width, height, radius } = surface(world, 1);
    world.setSurfaces([{ id: 1, x: x + 80, y: y + 60, width, height, radius, kind: 'surface', active: true }]);
    world.balls.list.forEach((one, index) => {
      expect(one.x).toBeCloseTo(before[index]!.x + 80);
      expect(one.y).toBeCloseTo(before[index]!.y + 60);
    });
    run(world, 2);
    expect(world.balls.list).toHaveLength(3);
    expect(world.balls.bonds).toHaveLength(2);
  });

  it('wake and fall when their element goes', () => {
    const world = asleep();
    world.setSurfaces([]);
    run(world, 0.2);
    expect(world.balls.list.some((one) => !one.asleep && one.vy > 100)).toBe(true);
    run(world, 4);
    conserved(world);
  });

  it('wake when the snow under them is taken away', () => {
    const world = asleep();
    surface(world, 1).field!.depth.fill(0);
    surface(world, 1).field!.firm.fill(0);
    world.step();
    expect(world.balls.list.every((one) => !one.asleep)).toBe(true);
  });

  it('wake when a ball hits them', () => {
    const world = asleep();
    const base = world.balls.list[0]!;
    ball(world, base.x - 80, base.y, 8, 300, 0);
    run(world, 0.25);
    expect(base.asleep).toBe(false);
  });

  it('sleep through a breeze but not through a gale on a bare element', () => {
    const world = makeWorld(STILL);
    const small = ball(world, 640, 395, 5);
    run(world, 2);
    expect(small.asleep).toBe(true);
    world.setSettings({ ...world.settings, wind: 40 });
    run(world, 3);
    expect(Math.abs(small.x - 640)).toBeLessThan(1);
    world.setSettings({ ...world.settings, wind: 300 });
    run(world, 3);
    expect(Math.abs(small.x - 640)).toBeGreaterThan(50);
  });

  it('keeps a snowman standing in a gale', () => {
    const world = asleep();
    world.setSettings({ ...world.settings, wind: 300, drift: 0 });
    run(world, 20);
    expect(world.balls.list).toHaveLength(3);
    expect(world.balls.bonds).toHaveLength(2);
    expect(Math.abs(world.balls.list[0]!.x - 640)).toBeLessThan(10);
  });
});

it('puts up no snowman with more balls than there may be', () => {
  const world = makeWorld({ ...STILL, maxBalls: 2 });
  expect(world.addSnowman(640, 0, 3, 1)).toBe(false);
  expect(world.addSnowman(640, 0, 2, 1)).toBe(true);
});
