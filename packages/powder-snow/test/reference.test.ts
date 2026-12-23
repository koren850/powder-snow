/**
 * The gates: one case for each measurable line of docs/claude-style-behaviour.md, in the measured scene (a
 * 2280 x 1111 page with the 656 x 103 message box), and the promises every change has to keep.
 *
 * Bands are the measured numbers with a little room, stated at each case, because the page says "about" and was read
 * from pixels. A line today's library misses is an `it.fails` named MISS with today's number, next to a case that keeps
 * it from getting worse. When a change meets such a line, `it.fails` turns red: make it a plain `it` then.
 */
import { describe, expect, it } from 'vitest';
import { areaForRadius } from '../src/geometry';
import { CELL, STEP, type Ball, type Settings, type SurfaceSpec } from '../src/model';
import { outlineScale } from '../src/render/ball-shape';
import { drawParticles } from '../src/render/particles-layer';
import { snowRuns } from '../src/render/snow-shape';
import { isWaving, waveAngle } from '../src/render/snowman-features';
import { findSnowmen } from '../src/render/snowman-layout';
import { themeFor } from '../src/render/theme';
import { resolveSettings } from '../src/settings/resolve';
import { totalArea } from '../src/snow/field';
import { World } from '../src/world';
import { hand, run, totalSnow } from './helpers';

const PAGE = { width: 2280, height: 1111 };
const BOX = { x: 812, y: 500, width: 656, height: 103, radius: 20 };
const SPEC: SurfaceSpec = { id: 1, kind: 'surface', active: true, ...BOX };
const MIDDLE = BOX.x + BOX.width / 2;

function scene(changes: Partial<Settings> = {}, seed = 1): World {
  const world = new World(resolveSettings('claude-style', { amount: 0, ...changes }), seed);
  world.view = { x: 0, y: 0, ...PAGE };
  world.resize(PAGE.width, PAGE.height, true);
  world.setSurfaces([{ ...SPEC }]);
  return world;
}

/** A scene with `depth` px of snow on the box that stays as it is. */
function snowed(depth: number): World {
  const world = scene({ startDepth: depth, growth: 0 });
  run(world, 0.1);
  return world;
}

const boxField = (world: World) => world.scene.surfaces.find((surface) => surface.id === 1)!.field!;
const groundField = (world: World) => world.scene.surfaces[0]!.field!;

/** Depths on the box at every column from `from` to `to` px from its left end. */
function depths(world: World, from: number, to: number): number[] {
  const field = boxField(world);
  const found: number[] = [];
  for (let x = from; x <= to; x += CELL) found.push(field.depth[Math.floor((x - field.start) / CELL)]!);
  return found;
}

const median = (values: readonly number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

function within(value: number, low: number, high: number): void {
  expect(value).toBeGreaterThanOrEqual(low);
  expect(value).toBeLessThanOrEqual(high);
}

function addBall(world: World, x: number, y: number, radius: number, vx = 0, vy = 0): Ball {
  const ball = world.balls.add(x, y, areaForRadius(radius), vx, vy);
  world.ledger.created += ball.area;
  return ball;
}

describe('falling snow', () => {
  const world = scene({ amount: 1 });
  run(world, 10);
  const flakes = world.flakes;
  const samples: { x: number; y: number; vx: number; vy: number; size: number }[] = [];
  for (let second = 0; second < 10; second++) {
    run(world, 1);
    for (let i = 0; i < flakes.count; i++) {
      const [x, y, vx, vy, size] = [flakes.x[i]!, flakes.y[i]!, flakes.vx[i]!, flakes.vy[i]!, flakes.size[i]!];
      samples.push({ x, y, vx, vy, size });
    }
  }

  it('is about 130 flakes per million px²', () => {
    within((flakes.count / (PAGE.width * PAGE.height)) * 1e6, 117, 143); // within 10 %
  });

  it('is of dots 1 to 2.2 px across', () => {
    within(Math.min(...samples.map((flake) => flake.size)), 0.95, 1.2);
    within(Math.max(...samples.map((flake) => flake.size)), 2, 2.25);
  });

  it('is partly transparent', () => {
    const opacities: number[] = [];
    const context = {
      globalAlpha: 1,
      save() {},
      restore() {},
      beginPath() {},
      rect() {},
      moveTo() {},
      lineTo() {},
      closePath() {},
      arc() {},
      fill() {
        opacities.push(this.globalAlpha);
      },
    };
    const theme = themeFor(world.settings, true);
    const drawing = context as unknown as CanvasRenderingContext2D;
    drawParticles(drawing, flakes, world.grains, theme, world.settings, 1);
    expect(Math.min(...opacities)).toBeGreaterThan(0.3);
    expect(Math.min(...opacities)).toBeLessThan(0.9);
  });

  it('falls at 16 to 20 px/s when small and 25 to 35 px/s when large', () => {
    const speeds = (low: number, high: number) =>
      median(samples.filter((flake) => flake.size >= low && flake.size <= high).map((flake) => flake.vy));
    within(speeds(1, 1.3), 16, 20);
    within(speeds(1.9, 2.2), 25, 35);
  });

  it('drifts sideways between -4 and +8 px/s', () => {
    within(Math.min(...samples.map((flake) => flake.vx)), -4.1, 0);
    within(Math.max(...samples.map((flake) => flake.vx)), 3, 8.1);
  });

  it('is over the whole page area', () => {
    for (const column of [0, 1, 2, 3]) {
      for (const row of [0, 1, 2]) {
        const [width, height] = [PAGE.width / 4, PAGE.height / 3];
        const here = samples.filter(
          (flake) => Math.floor(flake.x / width) === column && Math.floor(flake.y / height) === row,
        );
        expect(here.length).toBeGreaterThan(0);
      }
    }
  });

  it.todo('does not block clicks (a matter of the page: e2e/pointer.spec.ts)');
});

describe('snow on the message box, as the page stays open', () => {
  // Seconds after opening, the measured middle depth, and the measured depth near the ends where there is one.
  const table = [
    { seconds: 20, middle: [0, 2], ends: [0, 0] },
    { seconds: 27, middle: [5, 6], ends: [0, 0] },
    { seconds: 34, middle: [7, 9], ends: [0, 0] },
    { seconds: 48, middle: [11, 14], ends: [0, 0] },
    { seconds: 64, middle: [14, 19], ends: [0, 2] },
    { seconds: 91, middle: [18, 26], ends: [0, 6] },
    { seconds: 391, middle: [37, 57], ends: null },
    { seconds: 691, middle: [45, 75], ends: null },
    { seconds: 1291, middle: [54, 87], ends: null },
    { seconds: 3600, middle: [57, 90], ends: null },
  ] as const;
  const world = scene();
  let age = 0;
  const at = table.map((row) => {
    // Stepped while there is something to see slide, then rested, which is how time passes on an idle page.
    if (row.seconds <= 91) run(world, row.seconds - age);
    else world.rest(row.seconds - age);
    age = row.seconds;
    return {
      ...row,
      middleNow: median(depths(world, 66, BOX.width - 66)),
      endsNow: median([...depths(world, 2, 11), ...depths(world, BOX.width - 11, BOX.width - 2)]),
    };
  });

  // 1 px of room: the measured values are whole px, read from pixels.
  it.each(at)('is in the measured range in the middle after $seconds s', ({ middle, middleNow }) => {
    within(middleNow, middle[0] - 1, middle[1] + 1);
  });

  // 1.5 px of room: a film that thin does not show in pixels read from a screen.
  it.each(at.filter((row) => row.ends))('is in the measured range near the ends after $seconds s', (row) => {
    within(row.endsNow, row.ends![0], row.ends![1] + 1.5);
  });

  it('grows quickly at first, then keeps slowing down', () => {
    const rates = [27, 48, 91, 391, 1291].map((seconds, index, all) => {
      const from = index === 0 ? 20 : all[index - 1]!;
      const depthAt = (when: number) => at.find((row) => row.seconds === when)!.middleNow;
      return (depthAt(seconds) - depthAt(from)) / (seconds - from);
    });
    for (let i = 1; i < rates.length; i++) expect(rates[i]!).toBeLessThan(rates[i - 1]!);
  });

  const field = boxField(world);
  const [outline] = snowRuns(field, 1, 'surface');

  it('has a smooth top with no spikes', () => {
    const tops = outline!.filter((point) => point.x > 40 && point.x < BOX.width - 40).map((point) => point.top);
    const bends = tops.slice(2).map((top, i) => Math.abs(top - 2 * tops[i + 1]! + tops[i]!));
    expect(Math.max(...bends)).toBeLessThan(1); // px of kink from one 3 px column to the next
  });

  it('follows the rounded corners and hangs slightly over both ends', () => {
    expect(snowRuns(field, 1, 'surface')).toHaveLength(1);
    within(outline![0]!.x, -10, -1);
    within(outline!.at(-1)!.x, BOX.width + 1, BOX.width + 10);
    // Lower at the tip than along the top, by the corner.
    expect(outline![0]!.bottom).toBeGreaterThan(8);
  });

  it('has a lower edge that is a little wavy', () => {
    const offsets = outline!
      .filter((point) => point.x > 40 && point.x < BOX.width - 40)
      .map((point) => point.bottom - field.base[Math.floor((point.x - field.start) / CELL)]!);
    within(Math.max(...offsets) - Math.min(...offsets), 0.5, 3);
  });

  /** Crests of the top that stand at least 2 px above the hollow before the next one. */
  function swells(seed: number): number {
    const late = scene({}, seed);
    late.rest(1291);
    let crests = 0;
    let low = 0;
    let high = 0;
    let rising = true;
    for (const depth of depths(late, 0, BOX.width)) {
      if (rising && depth < high - 2) {
        crests++;
        rising = false;
        low = depth;
      } else if (!rising && depth > low + 2) {
        rising = true;
        high = depth;
      }
      low = Math.min(low, depth);
      high = Math.max(high, depth);
    }
    return crests;
  }
  const crests = [1, 2, 3, 4, 5, 6, 7, 8].map(swells);

  it.fails('MISS, now one dome on 6 of 8 seeds: has two or three broad swells along the top', () => {
    within(median(crests), 2, 3);
  });

  it('has at least one broad swell and never more than three', () => {
    within(Math.min(...crests), 1, 3);
    within(Math.max(...crests), 1, 3);
  });
});

describe('snow on the ground', () => {
  const worlds = [1, 2, 3, 4].map((seed) => scene({}, seed));
  let age = 0;
  /** Every seed's ground at this age, away from the page's very edges. */
  function at(seconds: number): number[][] {
    for (const world of worlds) world.rest(seconds - age);
    age = seconds;
    return worlds.map((world) => [...groundField(world).depth].slice(20, -20));
  }
  const early = at(300);
  // The ground starts at 7 minutes; the depths were measured 5, 15, 25 and 35 minutes after the start.
  const later = [
    { after: 5, range: [7, 30], grounds: at(720) },
    { after: 15, range: [37, 141], grounds: at(1320) },
    { after: 25, range: [67, 243], grounds: at(1920) },
    { after: 35, range: [78, 283], grounds: at(2520) },
  ];

  it('has nothing in the first 5 minutes', () => {
    expect(Math.max(...early.flat())).toBe(0);
  });

  it('has started by 10 minutes', () => {
    const world = scene();
    world.rest(600);
    expect(Math.min(...groundField(world).depth)).toBeGreaterThan(0);
  });

  it.each(later)('is in the measured range $after minutes after it starts', ({ range, grounds }) => {
    within(Math.min(...grounds.flat()), range[0]!, range[1]!);
    within(Math.max(...grounds.flat()), range[0]!, range[1]!);
  });

  it('forms broad hills, highest near the edges and lowest around the middle', () => {
    for (const ground of later[3]!.grounds) {
      const part = (from: number, to: number) =>
        mean(ground.slice(Math.floor(ground.length * from), Math.floor(ground.length * to)));
      const middle = part(0.4, 0.6);
      expect(part(0, 0.2)).toBeGreaterThan(middle * 1.2);
      expect(part(0.8, 1)).toBeGreaterThan(middle * 1.2);
      const steps = ground.slice(1).map((depth, i) => Math.abs(depth - ground[i]!));
      expect(Math.max(...steps)).toBeLessThan(CELL); // no step steeper than 45 degrees
    }
  });
});

describe('the look', () => {
  const settings = resolveSettings('claude-style');

  it('is off-white on a dark page, with no outlines', () => {
    const theme = themeFor(settings, true);
    expect(theme.snow).toBe('#e8e8e6');
    expect(theme.rim).toBe(0);
    expect(theme.flakeEdge).toBe('');
  });

  it('has balls that are slightly irregular circles', () => {
    for (const seed of [0.1, 0.4, 0.7]) {
      const reaches = Array.from({ length: 40 }, (_, i) => outlineScale(seed, (i / 40) * 2 * Math.PI));
      within(Math.max(...reaches) - Math.min(...reaches), 0.02, 0.1);
    }
  });

  it.todo('has soft, broad, slightly darker shadows and fine grain (pixels: film it)');
  it.todo('shades balls towards the lower right (pixels: film it)');
});

describe('the pointer', () => {
  it('ploughs without pressing: 6 px above 24 px of snow it clears to the box and heaps about 39 px', () => {
    const world = snowed(24);
    const mouse = hand(world);
    mouse.move(BOX.x + 100, BOX.y - 60, 0);
    mouse.move(BOX.x + 100, BOX.y - 6, 0.05);
    mouse.move(BOX.x + 200, BOX.y - 6, 0.5);
    run(world, 2);
    const track = depths(world, 120, 180);
    expect(mean(track)).toBeLessThan(1);
    expect(Math.max(...track)).toBeLessThan(4);
    within(Math.max(...depths(world, 200, 320)), 34, 44); // the heap, in front of where the pointer stopped
    expect(Math.max(...depths(world, 0, 90))).toBeLessThan(26);
  });

  /** Presses into `depth` px of snow and drags along the box top at 200 px/s, once to each stop. */
  function drag(depth: number, stops: number[]) {
    const world = snowed(depth);
    const before = totalSnow(world);
    const mouse = hand(world);
    let x = 130;
    mouse.move(BOX.x + x, BOX.y - depth / 2, 0);
    expect(mouse.press()).toBe(true);
    for (const stop of stops) {
      mouse.move(BOX.x + stop, BOX.y - 4, Math.abs(stop - x) / 200);
      x = stop;
    }
    const [ball] = world.balls.list;
    return { world, ball: ball!, lost: before - totalSnow(world) };
  }

  // The measured 28, 40 and 45 px; the bands allow 6 to 8 px, as the page gives "about" and one run of each.
  it.each([
    { path: '200 px through 14 px of snow', depth: 14, stops: [330], diameter: [24, 34] },
    { path: '600 px back and forth through 22 px', depth: 22, stops: [330, 130, 330], diameter: [34, 46] },
    { path: '200 px through 25 px', depth: 25, stops: [330], diameter: [38, 50] },
  ])('makes a ball of the measured size from $path', ({ depth, stops, diameter }) => {
    const { ball, lost } = drag(depth, stops);
    within(2 * ball.radius, diameter[0]!, diameter[1]!);
    expect(lost).toBeCloseTo(0, 0);
  });

  it.each([14, 25])('keeps 60 to 90 %% of the %i px snow it passes and heaps the rest at the end', (depth) => {
    const { world, ball } = drag(depth, [330]);
    within(ball.area / ((200 + 2 * ball.radius) * depth), 0.6, 0.9);
    expect(Math.max(...depths(world, 340, 420))).toBeGreaterThan(depth + 5);
  });

  it('leaves bare box behind a held ball', () => {
    const { world } = drag(14, [330]);
    expect(mean(depths(world, 150, 280))).toBeLessThan(1);
  });

  // The share of a 100 px jump still to go, measured on a 28 and a 40 px ball; within 5 points.
  const spring = [
    { radius: 14, left: [0.59, 0.3, 0.13, 0.01] },
    { radius: 20, left: [0.71, 0.46, 0.26, 0.06] },
  ];
  it.each(spring)('is followed by a ball of radius $radius at the measured pace', ({ radius, left }) => {
    const world = scene({ growth: 0 });
    const ball = addBall(world, 300, 150, radius);
    const mouse = hand(world);
    mouse.move(300, 150, 0);
    expect(mouse.press()).toBe(true);
    run(world, 0.2);
    mouse.move(400, 150, 0);
    const toGo = [1];
    for (let step = 0; step < 30; step++) {
      world.step();
      toGo.push((400 - ball.x) / 100);
    }
    [42, 75, 108, 176].forEach((milliseconds, index) => {
      const step = milliseconds / 1000 / STEP;
      const from = Math.floor(step);
      const now = toGo[from]! + (toGo[from + 1]! - toGo[from]!) * (step - from);
      within(now, left[index]! - 0.05, left[index]! + 0.05);
    });
    expect(Math.min(...toGo)).toBeGreaterThan(-0.005); // never overshoots
  });

  it('shows an open hand over snow and a closed one while holding', () => {
    const world = snowed(24);
    const mouse = hand(world);
    expect(world.hand.cursor).toBe('none');
    mouse.move(MIDDLE, BOX.y - 12, 0);
    expect(world.hand.cursor).toBe('grab');
    mouse.press();
    expect(world.hand.cursor).toBe('grabbing');
  });

  it('lets go of a ball that then falls at about 1490 px/s²', () => {
    const world = scene();
    const ball = addBall(world, 300, 100, 20);
    run(world, 0.1);
    const before = ball.vy;
    run(world, 0.1);
    within((ball.vy - before) / 0.1, 1440, 1510);
  });

  it('throws a ball that is let go while moving', () => {
    const world = scene();
    const ball = addBall(world, 300, 200, 14);
    const mouse = hand(world);
    mouse.move(300, 200, 0);
    mouse.press();
    mouse.move(600, 200, 0.5);
    mouse.release();
    run(world, 0.2);
    expect(ball.vx).toBeGreaterThan(400);
  });

  it('can roll a ball along the box, which goes on for a while and comes to rest there', () => {
    const world = snowed(14);
    world.addBall(BOX.x + 100, 1, 14, 0, 0);
    run(world, 1.5);
    const [ball] = world.balls.list;
    const from = ball!.x;
    Object.assign(ball!, { vx: 150, asleep: false, calmFor: 0 });
    run(world, 0.5);
    expect(ball!.vx).toBeGreaterThan(20);
    run(world, 6);
    expect(ball!.x - from).toBeGreaterThan(40);
    expect(ball!.asleep).toBe(true);
    expect(ball!.support).toBe(1);
  });
});

describe('balls', () => {
  it.each([0, 24])('cannot pass through the box: thrown hard at its side with %i px of snow, it breaks', (depth) => {
    const world = snowed(depth);
    addBall(world, BOX.x - 110, BOX.y + 50, 14, 1200);
    for (let step = 0; step < 60; step++) {
      world.step();
      for (const ball of world.balls.list) expect(ball.x + ball.radius).toBeLessThan(BOX.x + 1);
    }
    expect(world.balls.list).toHaveLength(0);
    expect(world.events.map((event) => event.type)).toContain('break');
    expect(world.grains.count).toBeGreaterThan(0);
  });

  it.each([0, 14, 24])('of 28 px break when dropped from 150 px onto %i px of snow', (depth) => {
    const world = snowed(depth);
    addBall(world, MIDDLE, BOX.y - depth - 14 - 150, 14);
    run(world, 2);
    expect(world.balls.list).toHaveLength(0);
  });

  it.each([0, 14, 24])('of 40 px survive 40 px onto %i px of snow and do not bounce', (depth) => {
    const world = snowed(depth);
    const ball = addBall(world, MIDDLE, BOX.y - depth - 20 - 40, 20);
    let lowest = ball.y;
    let rebound = 0;
    for (let step = 0; step < 120; step++) {
      world.step();
      lowest = Math.max(lowest, ball.y);
      rebound = Math.max(rebound, lowest - ball.y);
    }
    expect(world.balls.list).toHaveLength(1);
    expect(rebound).toBeLessThan(1);
  });

  it('number at most 12', () => {
    const world = scene();
    for (let i = 0; i < 15; i++) addBall(world, 100 + 100 * i, PAGE.height - 30, 10);
    run(world, 0.5);
    expect(world.balls.list).toHaveLength(12);
  });
});

describe('snowmen', () => {
  /** A ball set down on another, `off` px to the side. */
  function pair(depth: number, off: number) {
    const world = snowed(depth);
    world.addBall(MIDDLE, 1, 18, 0, 0);
    run(world, 2);
    const [body] = world.balls.list;
    const head = addBall(world, body!.x + off, body!.y - body!.radius - 13 - 10, 13);
    run(world, 4);
    return { world, body: body!, head };
  }

  it.each([0, 5])('are made by a ball placed on another, %i px off its middle: it sticks', (off) => {
    const { world, body, head } = pair(14, off);
    expect(world.balls.bonds).toHaveLength(1);
    expect(Math.abs(head.x - body.x)).toBeLessThan(0.3 * (body.y - head.y)); // upright
  });

  it('have a face from two balls on, on the upper one', () => {
    const { world, body, head } = pair(14, 2);
    expect(findSnowmen(world.balls.list, world.balls.bonds)).toEqual([{ head, body, balls: 2 }]);
  });

  it('wave one arm briefly', () => {
    expect(isWaving(0.5)).toBe(true);
    expect(Math.max(...[0.2, 0.4, 0.6, 0.8].map((age) => Math.abs(waveAngle(age))))).toBeGreaterThan(0.2);
    expect(isWaving(5)).toBe(false);
  });

  it.each([14, 24])('stand with their base a little way into %i px of snow', (depth) => {
    const { world, body } = pair(depth, 0);
    // The snow beside the base, outside what it presses.
    const column = (x: number) => depths(world, x - BOX.x, x - BOX.x)[0]!;
    const beside = BOX.y - Math.max(column(body.x - body.radius - 6), column(body.x + body.radius + 6));
    within(body.y + body.radius - beside, 1, 8);
  });

  it('are full with three balls, which announces them', () => {
    const world = snowed(14);
    world.addSnowman(MIDDLE, 1, 3, 1);
    run(world, 3);
    expect(world.balls.bonds).toHaveLength(2);
    expect(findSnowmen(world.balls.list, world.balls.bonds)[0]!.balls).toBe(3);
  });

  it('are at most 3 balls high', () => {
    const world = snowed(14);
    world.addSnowman(MIDDLE, 1, 3, 1);
    run(world, 2);
    const top = world.balls.list.at(-1)!;
    addBall(world, top.x, top.y - top.radius - 14, 8);
    run(world, 4);
    expect(world.balls.list.length).toBeLessThanOrEqual(3);
    expect(Math.max(...world.balls.list.map((ball) => ball.level))).toBeLessThanOrEqual(3);
  });

  /**
   * How many of 12 ways of setting three small balls down, one a second, end as a snowman. A ball holds three times
   * the area of its disc, so these are 14, 10 and 8 px in radius, or 12, 9 and 7, let go some way above each other.
   */
  function threeByHand(): number {
    let standing = 0;
    for (const gap of [1, 6, 15]) {
      for (const off of [0, 2]) {
        for (const sizes of [
          [24, 18, 13],
          [20, 16, 12],
        ]) {
          const world = scene({ growth: 0, gustiness: 0 });
          let below: Ball | null = null;
          for (const [index, size] of sizes.entries()) {
            const y: number = below ? below.y - below.radius - size - gap : BOX.y - size - 3;
            below = world.balls.add(BOX.x + 300 + (index ? off : 0), y, Math.PI * size ** 2);
            run(world, 1);
          }
          run(world, 5);
          if (world.balls.bonds.length === 2 && world.balls.list.length === 3) standing++;
        }
      }
    }
    return standing;
  }
  const standing = threeByHand();

  it.fails('MISS, now 10 of 12: a third ball set on two always makes a snowman', () => {
    expect(standing).toBe(12);
  });

  it('a third ball set on two makes a snowman at least 10 times in 12', () => {
    expect(standing).toBeGreaterThanOrEqual(10);
  });
});

describe('what every change keeps', () => {
  /** A busy twenty seconds with everything in it: ploughing, a dragged ball, a throw, a fall that breaks. */
  function play(world: World): void {
    const mouse = hand(world);
    run(world, 0.1);
    world.addSnowman(BOX.x + 500, 1, 3, 1);
    mouse.move(BOX.x + 60, BOX.y - 60, 0);
    mouse.move(BOX.x + 60, BOX.y - 8, 0.1);
    mouse.move(BOX.x + 250, BOX.y - 8, 0.6);
    mouse.move(BOX.x + 120, BOX.y - 14, 0.5);
    mouse.press();
    mouse.move(BOX.x + 320, BOX.y - 10, 1);
    mouse.move(BOX.x + 480, BOX.y - 200, 0.2);
    mouse.release();
    addBall(world, 300, 100, 16);
    mouse.move(100, 100, 0.2);
    run(world, 3);
  }
  const busy = () => scene({ amount: 1, startDepth: 20 });

  it('the same seed and input give the same snow', () => {
    const state = (world: World) => ({
      balls: world.balls.list.map(({ x, y, area, angle }) => ({ x, y, area, angle })),
      snow: world.scene.surfaces.map((surface) => Array.from(surface.field!.depth)),
      crumbs: Array.from(world.grains.x.subarray(0, world.grains.count)),
      flakes: Array.from(world.flakes.x.subarray(0, world.flakes.count)),
    });
    const [first, second] = [busy(), busy()];
    play(first);
    play(second);
    expect(state(second)).toEqual(state(first));
  });

  it('snow is only made and lost where the ledger says', () => {
    const world = busy();
    play(world);
    const { created, lost } = world.ledger;
    expect(Math.abs(totalSnow(world) - (created - lost)) / created).toBeLessThan(1e-6);
    expect(totalArea(boxField(world))).toBeGreaterThan(0);
  });

  /** Plays, then whether the world comes to rest, so that the page stops drawing, within 20 s of the last touch. */
  function restsAfterPlay(changes: Partial<Settings>): boolean {
    const world = scene({ startDepth: 20, ...changes });
    play(world); // its last touch is 3 s before it ends
    for (let step = 0; step < 17 / STEP && !world.resting; step++) world.step();
    return world.resting;
  }

  it('the world comes to rest within 20 s of the last touch, with no more snow gathering', () => {
    expect(restsAfterPlay({ growth: 0 })).toBe(true);
  });

  const restsWhileGathering = restsAfterPlay({});

  it.fails('MISS, now over 5 minutes: it also comes to rest within 20 s while snow is still gathering', () => {
    expect(restsWhileGathering).toBe(true);
  });

  it('an untouched page comes to rest while snow is still gathering', () => {
    const world = scene();
    world.rest(60);
    for (let step = 0; step < 2 / STEP && !world.resting; step++) world.step();
    expect(world.resting).toBe(true);
  });
});
