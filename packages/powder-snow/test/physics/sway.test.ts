/** A stack on its foot: it rocks, settles or goes over as one body (architecture, section 4.6). */
import { describe, expect, it } from 'vitest';
import { GRAIN } from '../../src/model';
import type { World } from '../../src/world';
import { hand, LONG, makeWorld, run, totalSnow } from '../helpers';
import { ball, laySnow } from './scenes';

const BOX = 1;

/** A sleeping snowman on the box, on `depth` px of snow. */
function standing(depth = 10): World {
  const world = makeWorld({ growth: 0 });
  if (depth > 0) {
    laySnow(
      world,
      BOX,
      () => depth,
      () => 0,
    );
  }
  world.addSnowman(640, BOX, 3, 1);
  run(world, 2);
  return world;
}

/** Degrees the head stands from straight above the foot, clockwise. */
function lean(world: World): number {
  const base = world.balls.list[0]!;
  const head = world.balls.list[2]!; // anything thrown at it comes after
  return (Math.atan2(head.x - base.x, base.y - head.y) * 180) / Math.PI;
}

/** Turns the whole snowman about the middle of its foot and lets it go. */
function tip(world: World, degrees: number): void {
  const base = world.balls.list[0]!;
  const pivot = { x: base.x, y: base.y + base.radius * (1 - base.flat) };
  const turn = (degrees * Math.PI) / 180;
  for (const one of world.balls.list) {
    const x = one.x - pivot.x;
    const y = one.y - pivot.y;
    one.x = one.previousX = pivot.x + x * Math.cos(turn) - y * Math.sin(turn);
    one.y = one.previousY = pivot.y + x * Math.sin(turn) + y * Math.cos(turn);
    one.angle += turn;
  }
  world.balls.wakeAll();
}

describe('a tipped snowman', () => {
  it('sways back from 8 degrees, past upright, and is soon still', () => {
    const world = standing();
    tip(world, 8);
    let furthestOver = 0;
    let settled = 0;
    for (let step = 1; step <= 180; step++) {
      world.step();
      furthestOver = Math.max(furthestOver, -lean(world));
      if (Math.abs(lean(world)) > 2) settled = step / 60;
    }
    expect(furthestOver).toBeGreaterThan(2);
    expect(settled).toBeLessThan(2);
    expect(world.balls.bonds).toHaveLength(2);
    expect(world.balls.list.every((one) => one.asleep)).toBe(true);
  });

  it('goes over in one piece from 25 degrees', () => {
    const world = standing();
    tip(world, 25);
    let steps = 0;
    while (lean(world) < 45 && steps < 120) {
      world.step();
      steps++;
    }
    expect(steps / 60).toBeGreaterThan(0.25);
    expect(steps / 60).toBeLessThan(1.2);
    expect(world.balls.bonds).toHaveLength(2);
  });
});

describe('a snowman that is struck', () => {
  /** Throws a light ball at the middle one from `gap` px off its side, and waits for whatever falls to land. */
  function strike(speed: number, gap = 32, seconds = 0.25): World {
    const world = standing();
    const middle = world.balls.list[1]!;
    ball(world, middle.x - middle.radius - 14 - gap, middle.y - 2, 14, speed, 0);
    run(world, seconds);
    return world;
  }

  /** The joints of the snowman itself, leaving out any the thrown ball has made. */
  function joints(world: World): number {
    const stone = world.balls.list[3]!;
    return world.balls.bonds.filter((bond) => bond.a !== stone && bond.b !== stone).length;
  }

  it('keeps both joints as a light snowball hits', () => {
    expect(joints(strike(300))).toBe(2);
  });

  // At 300 px/s it depends on the exact spot whether the snowman is knocked over, so standing is pinned at 250.
  it('is still standing, whole, long after a light snowball', () => {
    for (const gap of [6, 20, 32, 45]) {
      const world = strike(250, gap, 3);
      expect(joints(world)).toBe(2);
      expect(Math.abs(lean(world))).toBeLessThan(5);
    }
  });

  it('comes apart under a hard one', () => {
    const world = strike(1200);
    run(world, 1);
    expect(world.balls.bonds.length).toBeLessThan(2);
  });

  it('sheds crumbs from a neck that breaks, and loses no snow', () => {
    const world = standing();
    const before = totalSnow(world) - world.ledger.created + world.ledger.lost;
    world.balls.list[2]!.vx = 600;
    world.balls.wakeAll();
    world.step();
    world.step();
    expect(world.grains.count).toBeGreaterThan(0);
    run(world, 1);
    expect(totalSnow(world) - world.ledger.created + world.ledger.lost).toBeCloseTo(before, 3);
  });
});

it('a snowman put down on the move, from the side, stays whole', () => {
  for (const sideways of [-200, 200]) {
    const world = standing(0);
    const { x, y } = world.balls.list[0]!;
    const mouse = hand(world);
    mouse.move(x, y, 0);
    expect(mouse.press()).toBe(true);
    run(world, 0.25);
    mouse.move(x - sideways / 2, y - 100, 0.5);
    run(world, 0.5);
    mouse.move(x + sideways / 2, y - 2, 0.7);
    run(world, 0.3);
    mouse.release();
    run(world, 2);
    expect(world.balls.bonds).toHaveLength(2);
    expect(Math.abs(lean(world))).toBeLessThan(5);
  }
});

it('a gale sways a snowman and does not walk it', LONG, () => {
  const world = standing();
  const x = world.balls.list[0]!.x;
  world.setSettings({ ...world.settings, wind: 300, storm: 1, gustiness: 2 });
  for (let step = 0; step < 3600; step++) {
    world.step();
    expect(Math.abs(world.balls.list[0]!.x - x)).toBeLessThan(2);
  }
  expect(world.balls.bonds).toHaveLength(2);
});

it('a gale leans a snowman only a little', () => {
  const world = standing();
  world.setSettings({ ...world.settings, wind: 300, storm: 1, gustiness: 2 });
  let most = 0;
  for (let step = 0; step < 1800; step++) {
    world.step();
    most = Math.max(most, Math.abs(lean(world)));
  }
  expect(most).toBeGreaterThan(0.5);
  expect(most).toBeLessThan(3);
});

describe('for a visitor who asks for less motion', () => {
  function calm(): World {
    const world = standing();
    world.reducedMotion = true;
    return world;
  }

  it('comes back from a tilt without swinging past', () => {
    const world = calm();
    tip(world, 8);
    let furthestOver = 0;
    for (let step = 0; step < 180; step++) {
      world.step();
      furthestOver = Math.max(furthestOver, -lean(world));
    }
    expect(furthestOver).toBeLessThan(0.5);
    expect(Math.abs(lean(world))).toBeLessThan(1);
  });

  it('cracks its necks without throwing crumbs, and keeps their snow', () => {
    const world = calm();
    const head = world.balls.list[2]!;
    const area = head.area;
    head.vx = 600;
    world.balls.wakeAll();
    world.step();
    world.step();
    // Snow squeezed from under the foot still flies; a neck's crumbs are the fine kind.
    expect([...world.grains.kind.slice(0, world.grains.count)]).not.toContain(GRAIN.fine);
    expect(head.area).toBe(area);
  });
});

describe('a snowman dug at', () => {
  /** Takes the snow from the box from `beyond` px right of its middle. */
  function dig(beyond: number): World {
    const world = standing();
    const surface = world.scene.surfaces.find((one) => one.id === BOX)!;
    const field = surface.field!;
    const middle = world.balls.list[0]!.x;
    for (let column = 0; column < field.columns; column++) {
      if (surface.x + field.start + column * 3 < middle + beyond) continue;
      field.depth[column] = field.firm[column] = 0;
    }
    world.balls.wakeAll();
    run(world, 3);
    return world;
  }

  it('stands while the snow under its foot is left', () => {
    expect(Math.abs(lean(dig(30)))).toBeLessThan(3);
  });

  it('goes over into a hole that reaches past its middle', () => {
    expect(lean(dig(-6))).toBeGreaterThan(40);
  });
});
