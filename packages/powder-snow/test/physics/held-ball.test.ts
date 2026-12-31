/** The ball in the hand: quick, never overshooting, and never trembling (architecture, section 4.5). */
import { describe, expect, it } from 'vitest';
import { areaForRadius, closestOnRounded } from '../../src/geometry';
import { STEP, type Ball } from '../../src/model';
import { ownHeights } from '../../src/snow/field';
import type { World } from '../../src/world';
import { hand, makeWorld, run, totalSnow } from '../helpers';
import { ball, GROUND, laySnow, speed, surface } from './scenes';

function take(world: World, held: Ball) {
  const mouse = hand(world);
  mouse.move(held.x, held.y, 0);
  expect(mouse.press()).toBe(true);
  return mouse;
}

/** The fastest the held ball moves, measured over two seconds after it has had one to arrive. */
function tremble(world: World, held: Ball): number {
  run(world, 1);
  let fastest = 0;
  for (let step = 0; step < 120; step++) {
    const { x, y } = held;
    world.step();
    fastest = Math.max(fastest, Math.hypot(held.x - x, held.y - y) * 60);
  }
  return fastest;
}

describe('a held ball pressed into something solid', () => {
  const places = [
    { name: 'the floor', from: [100, 800], to: [100, 1200] },
    { name: 'a wall', from: [100, 800], to: [-300, 800] },
    { name: 'the box', from: [640, 340], to: [640, 450] },
    { name: 'the corner of floor and wall', from: [100, 800], to: [-300, 1200] },
  ];
  for (const { name, from, to } of places) {
    it(`lies quietly against ${name}`, () => {
      const world = makeWorld({ growth: 0 });
      const held = ball(world, from[0]!, from[1]!, 14);
      const mouse = take(world, held);
      mouse.move(to[0]!, to[1]!, 0.3);
      expect(tremble(world, held)).toBeLessThan(3);
      const box = surface(world, 1);
      expect(closestOnRounded(box, 20, held.x, held.y).distance).toBeGreaterThan(13);
      expect(held.x).toBeGreaterThan(13);
      expect(held.y).toBeLessThan(GROUND - 13);
    });
  }

  it('lies quietly against another ball', () => {
    const world = makeWorld({ growth: 0 });
    const lying = ball(world, 100, GROUND - 14, 14);
    const held = ball(world, 100, 700, 14);
    const mouse = take(world, held);
    mouse.move(100, GROUND - 20, 0.6);
    expect(tremble(world, held)).toBeLessThan(3);
    expect(speed(lying)).toBeLessThan(3);
  });

  it('does not shoot off when the pointer comes out again', () => {
    const world = makeWorld({ growth: 0 });
    const held = ball(world, 640, 300, 14);
    const mouse = take(world, held);
    mouse.move(640, 450, 0.3);
    run(world, 1);
    let fastest = 0;
    for (let step = 1; step <= 60; step++) {
      mouse.move(640, 450 - step * 2.5, 1 / 60);
      fastest = Math.max(fastest, speed(held));
    }
    expect(fastest).toBeLessThan(200);
  });
});

describe('a held ball following the pointer', () => {
  // The share of a 100 px jump still to go, as measured on a 28 px and a 40 px ball.
  const measured = [
    { radius: 14, left: [0.59, 0.3, 0.13, 0.01] },
    { radius: 20, left: [0.71, 0.46, 0.26, 0.06] },
  ];
  const times = [0.042, 0.075, 0.108, 0.176];

  for (const { radius, left } of measured) {
    it(`arrives as measured, without overshooting (radius ${radius})`, () => {
      const world = makeWorld({ growth: 0 });
      const held = ball(world, 100, 200, radius);
      const mouse = take(world, held);
      run(world, 0.5);
      const startX = held.x;
      mouse.move(200, 200, 0);
      const path = [1];
      for (let step = 0; step < 60; step++) {
        world.step();
        path.push((startX + 100 - held.x) / 100);
      }
      times.forEach((time, index) => {
        const at = time * 60;
        const low = Math.floor(at);
        const value = path[low]! + (path[low + 1]! - path[low]!) * (at - low);
        expect(Math.abs(value - left[index]!)).toBeLessThan(0.1);
      });
      expect(Math.min(...path)).toBeGreaterThan(-0.001);
    });
  }

  it('is thrown with the speed it has when let go', () => {
    const world = makeWorld({ growth: 0 });
    const held = ball(world, 100, 250, 14);
    const mouse = take(world, held);
    mouse.move(400, 250, 0.5);
    mouse.release();
    expect(held.vx).toBeGreaterThan(450);
    const releasedAt = held.x;
    run(world, 0.3);
    expect(held.x).toBeGreaterThan(releasedAt + 100);
  });

  it('gathers a ball of the measured size from 200 px of snow, and keeps every bit', () => {
    for (const [depth, from, to] of [
      [14, 24, 34],
      [25, 36, 50],
    ] as const) {
      const world = makeWorld({ growth: 0, startDepth: depth });
      const box = surface(world, 1).field!;
      box.cap.fill(60);
      for (let column = 0; column < box.columns; column++) {
        world.ledger.created += (depth - box.depth[column]!) * 3;
        box.depth[column] = depth;
      }
      const mouse = hand(world);
      mouse.move(450, 400 - depth + 3, 0);
      run(world, 0.1);
      mouse.press();
      mouse.move(650, 397, 1);
      const across = 2 * world.balls.list[0]!.radius;
      expect(across).toBeGreaterThan(from);
      expect(across).toBeLessThan(to);
      expect(totalSnow(world)).toBeCloseTo(world.ledger.created - world.ledger.lost, 1);
    }
  });
});

describe('a held ball and the snow', () => {
  /** A box under `depth` px of snow, and a mouse that has pressed into it 30 px from its left end. */
  function pressed(depth: number) {
    const world = makeWorld({ growth: 0, startDepth: depth });
    run(world, 0.1);
    const mouse = hand(world);
    mouse.move(350, 400 - depth + 3, 0);
    run(world, 0.1);
    expect(mouse.press()).toBe(true);
    return { world, mouse, held: world.balls.list[0]!, box: surface(world, 1).field! };
  }

  const slice = (depths: Float64Array, start: number, from: number, to: number) =>
    [...depths].slice(Math.floor((from - 320 - start) / 3), Math.floor((to - 320 - start) / 3));

  it('leaves a bare track in 14 px of snow, as measured', () => {
    const { mouse, box } = pressed(14);
    mouse.move(350, 394, 0.2);
    mouse.move(550, 394, 200 / 300);
    expect(Math.max(...slice(box.depth, box.start, 400, 500))).toBeLessThan(2);
  });

  // As in the recording that showed it: it stood all the snow of the box up before it as a wall, taller than itself.
  it.each([
    [24, 50],
    [24, 300],
    [30, 300],
    [45, 50],
    [45, 300],
  ])('rolls over %i px of snow at %i px/s and pushes no wall of it ahead', (depth, pace) => {
    const { mouse, held, box } = pressed(depth);
    mouse.move(350, 410, 0.2); // the hand is often lower than the ball can go
    let tallest = 0;
    for (let x = 350; x < 850; x += 25) {
      mouse.move(x + 25, 410, 25 / pace);
      if (x < 450) continue; // the ball is still small
      tallest = Math.max(tallest, ...slice(ownHeights(box), box.start, held.x + held.radius, 960));
    }
    expect(tallest).toBeLessThan(Math.max(depth + 6, 40));
    expect(Math.max(...slice(ownHeights(box), box.start, 500, 750))).toBeLessThan(0.7 * depth);
  });

  it('comes down onto the box without a snap', () => {
    const { world, mouse, held } = pressed(24);
    mouse.move(500, 340, 0.3);
    run(world, 1);
    let fastest = 0;
    for (let step = 1; step <= 240; step++) {
      const { y } = held;
      mouse.move(500, 340 + step / 3, 1 / 60);
      fastest = Math.max(fastest, Math.abs(held.y - y) * 60);
    }
    expect(fastest).toBeLessThan(30);
  });
});

describe('a held ball and ground snow', () => {
  /** `cover` px of snow on the ground, which stays as it is. */
  function covered(cover: number) {
    const world = makeWorld({ growth: 0 });
    const field = surface(world, 0).field!;
    field.depth.fill(cover);
    return { world, field, depthAt: (x: number) => field.depth[Math.floor((x - field.start) / 3)]! };
  }

  it('does not dig the snow out from under itself when held still', () => {
    const { world, depthAt } = covered(112);
    const mouse = hand(world);
    mouse.move(600, GROUND - 100, 0);
    mouse.press();
    run(world, 3);
    const { ball: held } = world.balls.grip!;
    expect(GROUND - depthAt(held.x) - (held.y + held.radius)).toBeLessThan(3);
  });

  it.each([0, 24])('is set down on %i px of it without a jump', (cover) => {
    const { world } = covered(cover);
    const from = GROUND - cover - 80;
    const held = world.balls.add(200, from, areaForRadius(16));
    const mouse = take(world, held);
    let fastest = 0;
    for (let step = 1; step <= 360; step++) {
      mouse.move(200, from + (20 * step) / 60, STEP);
      fastest = Math.max(fastest, speed(held));
    }
    expect(fastest).toBeLessThan(30);
  });
});

/** A ball pressed out of `depth` px of loose snow at `height` px above the bare surface. */
function rolledUp(on: 'box' | 'ground', depth: number, height: number, hold = 0.2, compaction = 0) {
  const world = makeWorld({ growth: 0, compaction });
  const target = surface(world, on === 'box' ? 1 : 0);
  target.field!.cap.fill(Infinity); // the setting lays no more than 60 px
  laySnow(
    world,
    target.id,
    () => depth,
    () => 0,
  );
  const mouse = hand(world);
  const y = target.y - height;
  mouse.move(400, y, 0);
  expect(mouse.press()).toBe(true);
  run(world, hold);
  return { world, mouse, held: world.balls.list[0]!, y, bare: target.y };
}

describe('a ball let go while it rolls in snow', () => {
  const cases = [14, 24, 35, 60].flatMap((depth) =>
    [200, 400, 650].map((pace) => ({ on: 'box' as const, depth, pace })),
  );
  const ground = [30, 60].flatMap((depth) => [200, 400].map((pace) => ({ on: 'ground' as const, depth, pace })));

  it.each([...cases, ...ground])('ploughs on into its own bank: $depth px on the $on, $pace px/s', (given) => {
    const { world, mouse, held, y, bare } = rolledUp(given.on, given.depth, given.depth / 2);
    mouse.move(450, y, 0.4);
    mouse.move(700, bare - 7, 250 / given.pace);
    const from = held.x;
    const thrown = held.vx;
    mouse.release();
    let slowest = 0;
    let slowing = 0;
    let highest = 0;
    for (let step = 0; step < 180 && world.balls.list.length > 0; step++) {
      world.step();
      slowest = Math.min(slowest, held.vx);
      if (held.vx > 0.1 * thrown) slowing++;
      highest = Math.max(highest, bare - held.y - held.radius);
    }
    // Let go gently it stays in the bank it stopped in, and thrown it comes to rest on the snow at most: snow sliding
    // under it once lifted it out on top, 70 px in a second.
    if (given.on === 'box' && given.pace === 200) expect(highest).toBeLessThan(given.depth / 2 + 5);
    if (given.on === 'box' && given.pace === 400) expect(highest).toBeLessThan(given.depth + 3);
    expect(slowing).toBeGreaterThanOrEqual(6);
    expect(slowest).toBeGreaterThan(-10);
    expect(held.x).toBeGreaterThan(from);
    // Thrown hard it can roll off the end of the box, and then it breaks on the ground.
    const fell = given.on === 'box' && given.pace === 650 && given.depth > 24;
    if (!fell) expect(world.events.filter(({ type }) => type === 'break')).toHaveLength(0);
    expect(totalSnow(world)).toBeCloseTo(world.ledger.created - world.ledger.lost, 1);
  });
});

it.each([24, 35, 60])('a ball let go in %i px of snow that compacts does not come back either', (depth) => {
  const { world, mouse, held, y, bare } = rolledUp('box', depth, depth / 2, 0.2, 1);
  mouse.move(450, y, 0.4);
  mouse.move(700, bare - 7, 250 / 400);
  const from = held.x;
  mouse.release();
  run(world, 3);
  expect(held.x).toBeGreaterThan(from);
});

it.each([400, 650])('a full-grown ball let go in deep snow at %i px/s does not burst of what clings to it', (pace) => {
  const world = makeWorld({ growth: 0 });
  surface(world, 0).field!.cap.fill(Infinity);
  const depth = () => 60;
  const firm = () => 0;
  laySnow(world, 0, depth, firm);
  const mouse = hand(world);
  mouse.move(300, GROUND - 30, 0);
  mouse.press();
  mouse.move(360, GROUND - 30, 0.5);
  mouse.move(960, GROUND - 7, 600 / pace);
  const held = world.balls.list[0]!;
  expect(held.radius).toBeGreaterThan(31.9);
  mouse.release();
  run(world, 5);
  expect(world.balls.list).toContain(held);
});

describe('a ball held deep in snow', () => {
  it.each([40, 60, 120])(
    'comes no higher than what it presses under it in %i px of it, and never leaps out',
    (depth) => {
      const { mouse, held, y, bare } = rolledUp('ground', depth, 0.4 * depth, 0.6);
      let highest = 0;
      let fastest = 0;
      for (let step = 1; step <= 60; step++) {
        const before = held.y;
        mouse.move(400 + (200 * step) / 60, y, STEP);
        fastest = Math.max(fastest, (before - held.y) / STEP);
        highest = Math.max(highest, bare - held.y - held.radius);
      }
      expect(fastest).toBeLessThan(150);
      expect(highest).toBeLessThan(depth / 2 + 3); // handled snow lies twice as dense
    },
  );

  it('grows no less in deeper snow, and presses down what it rolls over on a box', () => {
    let last = 0;
    for (const depth of [32, 44, 59, 70, 80]) {
      const { world, mouse, held, y } = rolledUp('box', depth, depth / 2);
      mouse.move(600, y, 1.25);
      expect(held.radius).toBeGreaterThan(last - 0.05);
      last = held.radius;
      if (depth !== 59) continue;
      const box = surface(world, 1).field!;
      const track = [...box.depth].slice(Math.floor((500 - 314) / 3), Math.floor((580 - 314) / 3));
      expect(Math.max(...track)).toBeLessThan(depth / 2 + 3);
    }
  });

  it('packs only a little of the snow over it when it is pressed', () => {
    const { world } = rolledUp('ground', 120, 50, 0.05);
    const { packed } = surface(world, 0).field!;
    expect(packed.reduce((sum, depth) => sum + depth, 0) * 3).toBeLessThan(200);
  });

  it('starts small there and grows by less than a px a step', () => {
    const { world, held } = rolledUp('ground', 120, 50, 0);
    let fastest = 0;
    for (let step = 0; step < 60; step++) {
      const before = held.radius;
      world.step();
      fastest = Math.max(fastest, held.radius - before);
    }
    expect(fastest).toBeLessThan(1);
    expect(held.radius).toBeGreaterThan(8);
  });
});

describe('a full-grown ball dragged to and fro over ground snow', () => {
  const DEPTH = 18;

  /** As in the recording that showed it: 2.4 times across the page, faster than the ball can follow. */
  function dragged() {
    const { world, mouse, held } = rolledUp('ground', DEPTH, 8);
    let behind = 0;
    for (const to of [1200, 100, 1200, 100]) {
      const from = held.x;
      for (let step = 1; step <= 60; step++) {
        const x = from + ((to - from) * step) / 60;
        mouse.move(x, GROUND - 8, STEP);
        behind = Math.max(behind, Math.abs(x - held.x));
      }
    }
    return { world, held, behind, field: surface(world, 0).field! };
  }

  it('leaves a pressed track, not a bare page with a dune at each end', () => {
    const { world, held, field } = dragged();
    expect(held.radius).toBeGreaterThan(30);
    const heights = [...field.depth].map((depth, column) => depth - field.packed[column]! * field.give);
    expect(Math.max(...heights)).toBeLessThan(2 * DEPTH);
    const bare = heights.filter((height) => height < 1).length / heights.length;
    expect(bare).toBeLessThan(0.35); // where it was small and took up all it met
    expect(totalSnow(world)).toBeCloseTo(world.ledger.created - world.ledger.lost, 1);
  });

  it('stays near the hand', () => {
    // 1100 px/s, at which the largest ball measured trails by 2 / 24 s.
    expect(dragged().behind).toBeLessThan(110);
  });
});

describe('a full ball on ground snow, however it is dragged', () => {
  /** Drags a ball of the largest size across `depth` px of snow, to world x `to`, and lets it go if asked. */
  function dragged(maxRadius: number, depth: number, to: number, pace = 900, settings = {}) {
    const world = makeWorld({ growth: 0, maxRadius, ...settings });
    const ground = surface(world, 0);
    ground.field!.cap.fill(Infinity);
    laySnow(
      world,
      0,
      () => depth,
      () => 0,
    );
    const held = ball(world, 300, GROUND - depth - maxRadius, maxRadius);
    const mouse = take(world, held);
    mouse.move(to, GROUND - 8, Math.abs(to - 300) / pace);
    const { depth: depths, packed, give } = ground.field!;
    return { world, mouse, held, highest: () => Math.max(...depths.map((all, at) => all - packed[at]! * give)) };
  }

  it.each([
    ['up to the side of the page', 32, 18, 1299],
    ['past the side of the page', 32, 18, 1400],
    ['past the other side', 32, 18, -100],
    ['when small, in deep snow', 10, 50, 1000],
  ])('piles nothing up %s', (_name, maxRadius, depth, to) => {
    const { world, highest } = dragged(maxRadius, depth, to);
    run(world, 0.5);
    expect(highest()).toBeLessThan(1.5 * depth);
  });

  it('does not grow with a pick-up of 0', () => {
    const { mouse, held } = dragged(32, 18, 900, 900, { pickup: 0 });
    const { radius } = held;
    mouse.move(300, GROUND - 8, 0.7);
    expect(held.radius).toBeCloseTo(radius, 5);
  });

  it('does not grow with a pick-up of 0 on snow that is dense already either', () => {
    const world = makeWorld({ growth: 0, pickup: 0 });
    laySnow(
      world,
      0,
      (x) => (Math.abs(x - 600) < 60 ? 72 : 18),
      () => 0,
    );
    const { depth, packed } = surface(world, 0).field!;
    packed.set(depth);
    const held = ball(world, 300, GROUND - 40, 14);
    const mouse = take(world, held);
    mouse.move(900, GROUND - 8, 1);
    expect(held.radius).toBeCloseTo(14, 5);
  });

  it('is kept as high past the side of the page as inside it', () => {
    const { world, held } = dragged(32, 18, 1400);
    run(world, 1);
    expect(GROUND - held.y - held.radius).toBeGreaterThan(6);
  });

  it.each([18, 40, 80, 190, 300])('is never lifted off the hand by %i px of snow', (depth) => {
    const { world, held } = dragged(32, depth, 900, 400);
    run(world, 0.3);
    expect(GROUND - 8 - held.y).toBeLessThan(held.radius + 1);
  });

  it('rolls on when let go, and comes to rest within the page', () => {
    const { world, mouse, held } = dragged(32, 18, 600, 300);
    const from = held.x;
    mouse.release();
    run(world, 6);
    expect(held.x - from).toBeGreaterThan(80);
    expect(held.x - from).toBeLessThan(400);
    expect(speed(held)).toBe(0);
  });
});

it('snow that a held ball sweeps off a box falls as scattered rubble, not as a string', () => {
  const world = makeWorld({ growth: 0, startDepth: 30 });
  run(world, 0.1);
  const held = ball(world, 200, 340, 30);
  const mouse = take(world, held);
  mouse.move(960, 372, 0.55);
  mouse.move(1010, 372, 0.12);
  const { x, y, count } = world.grains;
  // What has just left the top of the heap is over its face, not in the air beside it.
  const high = [...x.slice(0, count)].filter((_, i) => y[i]! < 360);
  expect(Math.min(...high)).toBeLessThan(972);
  const places = [...x.slice(0, count)];
  expect(count).toBeGreaterThan(40);
  expect(Math.max(...places) - Math.min(...places)).toBeGreaterThan(35);
  const inLine = (place: number) => places.filter((other) => Math.abs(other - place) < 1.5).length;
  expect(Math.max(...places.map(inLine)) / count).toBeLessThan(0.2);
});
