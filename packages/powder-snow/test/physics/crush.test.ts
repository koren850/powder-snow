/** Snow that gives way (architecture, section 4.12). */
import { describe, expect, it } from 'vitest';
import { areaForRadius, heightOf } from '../../src/geometry';
import type { Settings } from '../../src/model';
import { shift } from '../../src/snow/field';
import { makeWorld, run, totalSnow } from '../helpers';

const BOX = { x: 320, y: 400, width: 656 };
const MIDDLE = 328; // px along the box

/** A box with `depth` px of fresh snow, falling to nothing at its ends as piled snow does. */
function snowed(depth: number, changes: Partial<Settings> = {}) {
  const world = makeWorld({ growth: 0, compaction: 1, ...changes });
  const field = world.scene.surfaces[1]!.field!;
  for (let column = 0; column < field.columns; column++) {
    const x = column * 3;
    const lay = Math.max(0, Math.min(depth, 0.75 * x, 0.75 * (BOX.width - x)));
    world.ledger.created += lay * 3;
    field.depth[column] = lay;
    field.cap[column] = 200;
  }
  run(world, 0.3);
  const top = (at: number) => heightOf(field, Math.floor((at - field.start) / 3));
  return { world, field, top };
}

/** Lets a ball of radius `r` arrive on 60 px of snow (or `depth`) with `speed`, or fall on it from `height`. */
function land(r: number, speed: number, { depth = 60, height = 1, changes = {} as Partial<Settings> } = {}) {
  const snow = snowed(depth, changes);
  const before = snow.top(MIDDLE);
  const ball = snow.world.balls.add(BOX.x + MIDDLE, BOX.y - before - r - height, areaForRadius(r), 0, speed);
  snow.world.ledger.created += ball.area;
  const total = totalSnow(snow.world);
  let rebound = 0;
  for (let step = 0; step < 180; step++) {
    snow.world.step();
    if (ball.y + ball.radius > BOX.y - before - 0.5) rebound = Math.max(rebound, -ball.vy);
  }
  let rim = 0;
  for (let across = r; across < r + 40; across += 3) rim = Math.max(rim, snow.top(MIDDLE + across) - before);
  return {
    ...snow,
    ball,
    total,
    rebound,
    rim,
    sink: before - snow.top(MIDDLE),
    survived: snow.world.balls.list.includes(ball),
  };
}

describe('snow that gives way', () => {
  it('is dented the deeper the faster a ball arrives, and throws up a rim', () => {
    const slow = land(14, 100);
    const fast = land(14, 500);
    expect(slow.sink).toBeGreaterThanOrEqual(3);
    expect(slow.sink).toBeLessThanOrEqual(5);
    expect(fast.sink).toBeGreaterThanOrEqual(9);
    // Three seconds later: it rises to 6 px, and what stands too steeply slides back.
    expect(fast.rim).toBeGreaterThanOrEqual(1.5);
    expect(Math.max(slow.rebound, fast.rebound)).toBeLessThanOrEqual(5);
  });

  it('saves a ball that falls far into deep powder', () => {
    const fall = { depth: 100, height: 300 };
    expect(land(14, 0, fall).survived).toBe(true);
    expect(land(14, 0, { ...fall, changes: { compaction: 0 } }).survived).toBe(false);
  });

  it('holds the same amount of snow in less height, and lets a ball that lies still dig no further', () => {
    const { world, ball, total, top } = land(14, 300);
    const rest = [ball.y, top(MIDDLE)];
    run(world, 30);
    expect([ball.y, top(MIDDLE)]).toEqual(rest);
    expect(world.resting).toBe(true);
    expect(totalSnow(world)).toBeCloseTo(total, 6);
  });

  it('keeps the groove of a rolling ball', () => {
    const { world, top } = snowed(25);
    const before = top(210);
    const ball = world.balls.add(BOX.x + 120, BOX.y - 25 - 13, areaForRadius(14), 300, 0);
    world.ledger.created += ball.area;
    const total = totalSnow(world);
    run(world, 10);
    expect(ball.x).toBeGreaterThan(BOX.x + 240);
    const groove = before - top(210);
    expect(groove).toBeGreaterThan(3);
    run(world, 10);
    expect(before - top(210)).toBeCloseTo(groove, 0);
    expect(totalSnow(world)).toBeCloseTo(total, 6);
  });

  it('throws crumbs and a puff of powder out of a hard landing, and none where spray is off', () => {
    const thrown = (spray: number) => {
      const { world } = snowed(60, { spray });
      const top = BOX.y - 60;
      const ball = world.balls.add(BOX.x + MIDDLE, top - 15, areaForRadius(14), 0, 700);
      world.ledger.created += ball.area;
      const total = totalSnow(world);
      run(world, 0.05);
      const flying = { grains: world.grains.count, motes: world.dust.length };
      expect(totalSnow(world)).toBeCloseTo(total, 4);
      return flying;
    };
    const splash = thrown(1);
    expect(splash.grains + splash.motes).toBeGreaterThan(0);
    expect(splash.motes).toBeGreaterThan(0);
    expect(thrown(0)).toEqual({ grains: 0, motes: 0 });
  });

  it('raises its puff at the very end of an element too, where no snow hangs over', () => {
    for (let x = 320 - 6; x < 320 + 4; x++) {
      const world = makeWorld({ compaction: 1, growth: 0 });
      const { field } = world.scene.surfaces[1]!;
      field!.depth.fill(20, 2, 30);
      world.balls.add(x, 340, areaForRadius(14), 0, 700);
      let motes = 0;
      for (let step = 0; step < 8; step++) {
        world.step();
        for (const { y } of world.dust) expect(Number.isFinite(y)).toBe(true);
        motes += world.dust.length;
      }
      expect(motes).toBeGreaterThan(0);
    }
  });

  it('comes to rest after balls have been thrown about in it', () => {
    const { world } = snowed(30);
    const balls = [
      { x: 150, r: 9, vx: 300 },
      { x: 250, r: 22, vx: -200 },
      { x: 330, r: 14, vx: 0 },
      { x: 450, r: 17, vx: -500 },
    ];
    for (const { x, r, vx } of balls) {
      world.ledger.created += world.balls.add(BOX.x + x, BOX.y - 150, areaForRadius(r), vx, 100).area;
      run(world, 0.5);
    }
    run(world, 30);
    expect(world.resting).toBe(true);
  });

  it('leaves snow as it was at compaction 0', () => {
    const { field } = land(14, 500, { changes: { compaction: 0 } });
    expect(field.yields).toBe(0);
    expect(field.packed.every((packed) => packed === 0)).toBe(true);
  });
});

describe('packed snow that slides', () => {
  it('keeps its height, so that it cannot slide to and fro for ever', () => {
    const { field } = snowed(20);
    field.packed[50] = field.firm[50] = field.depth[50]!;
    const height = () => heightOf(field, 50) + heightOf(field, 51);
    const before = height();
    shift(field, 50, 51, 6);
    expect(height()).toBeCloseTo(before, 9);
    expect(field.packed[51]).toBe(6);
    expect(field.depth[50]! + field.depth[51]!).toBeCloseTo(40, 9);
  });
});

it('presses one hollow for one landing', () => {
  const world = makeWorld({ growth: 0, startDepth: 24 });
  run(world, 0.1);
  const field = world.scene.surfaces[1]!.field!;
  const middle = Math.floor((MIDDLE - field.start) / 3);
  const before = heightOf(field, middle);
  const ball = world.balls.add(BOX.x + MIDDLE, BOX.y - before - 14 - 85, areaForRadius(14), 0, 0);
  const drops: number[] = [];
  let last = before;
  for (let step = 0; step < 60; step++) {
    world.step();
    const now = heightOf(field, middle);
    if (last - now > 2) drops.push(last - now);
    last = now;
  }
  expect(world.balls.list).toContain(ball);
  expect(drops).toHaveLength(1);
});
