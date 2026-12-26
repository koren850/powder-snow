/**
 * What the pointer takes hold of and what it does to lying snow. The snow is the real one; the balls are a small
 * stand-in, so that these tests are about the hand alone. Numbers are those of the behaviour description.
 */
import { describe, expect, it, vi } from 'vitest';
import { Hand, type HandContext } from '../../src/interaction/hand';
import { STEP, type Ball, type Grip, type PointerKind, type Pusher, type Surface } from '../../src/model';
import { createGrains } from '../../src/physics/air/grains';
import { Wind } from '../../src/physics/air/wind';
import type { BallSet } from '../../src/physics/balls';
import { resolveSettings } from '../../src/settings/resolve';
import { columnAt, createField, totalArea } from '../../src/snow/field';

vi.mock('../../src/physics/balls', () => ({
  setBallArea: (ball: Ball, area: number) => {
    ball.area = area;
    ball.radius = Math.sqrt(area / (3 * Math.PI));
  },
}));

const BOX_TOP = 400;

function fakeBalls() {
  const balls = {
    list: [] as Ball[],
    grip: null as Grip | null,
    pusher: null as Pusher | null,
    under: (x: number, y: number, slack: number) =>
      balls.list.find((ball) => Math.hypot(x - ball.x, y - ball.y) <= ball.radius + slack) ?? null,
    besideOf: () => null, // rolling a ball along is tested in rolling.test.ts
    add(x: number, y: number, area: number) {
      const radius = Math.max(3, Math.sqrt(area / (3 * Math.PI)));
      const ball = { x, y, area, radius, vx: 0, vy: 0, spin: 0 } as Ball;
      balls.list.push(ball);
      return ball;
    },
    grab(ball: Ball, x: number, y: number) {
      balls.grip = { ball, goalX: ball.x, goalY: ball.y, offsetX: x - ball.x, offsetY: y - ball.y };
    },
    release() {
      balls.grip = null;
    },
  };
  return balls;
}

/** A 656 px wide box at (320, 400) with `depth` px of loose snow all along it. */
function setup(depth = 24, changes = {}) {
  const field = createField(656, 20);
  field.depth.fill(depth);
  const box: Surface = {
    id: 1,
    x: 320,
    y: BOX_TOP,
    width: 656,
    height: 100,
    radius: 20,
    kind: 'surface',
    active: true,
    field,
  };
  const balls = fakeBalls();
  const context: HandContext = {
    balls: balls as unknown as BallSet,
    scene: { surfaces: [box], width: 1300, height: 900 },
    wind: new Wind(1),
    grains: createGrains(600),
    settings: resolveSettings('claude-style', { pickup: 0, ...changes }), // so that no ball forms in a sweep
  };
  const hand = new Hand(context);
  let time = 0;
  let position = { x: 0, y: 0 };
  let kind: PointerKind = 'mouse';
  const sample = () => ({ ...position, time, kind });

  function step(seconds: number): void {
    for (let count = Math.round(seconds / STEP); count > 0; count--) {
      time += STEP;
      hand.step(STEP);
    }
  }

  return {
    hand,
    balls,
    box,
    context,
    step,
    use: (pointer: PointerKind) => (kind = pointer),
    /** Puts the pointer somewhere without sweeping the way there. */
    appear(x: number, y: number) {
      hand.cancel();
      position = { x, y };
      hand.move(sample());
    },
    move(x: number, y: number, seconds: number) {
      const from = position;
      const count = Math.max(1, Math.round(seconds / STEP));
      for (let index = 1; index <= count; index++) {
        time += STEP;
        position = { x: from.x + ((x - from.x) * index) / count, y: from.y + ((y - from.y) * index) / count };
        hand.move(sample());
        hand.step(STEP);
      }
    },
    press(x: number, y: number) {
      position = { x, y };
      return hand.down(sample());
    },
    release: () => hand.up(sample()),
    depthAt: (x: number) => field.depth[columnAt(box, x)]!,
    total: () => {
      const flying = context.grains.area.subarray(0, context.grains.count).reduce((sum, area) => sum + area, 0);
      return totalArea(field) + flying + balls.list.reduce((sum, ball) => sum + ball.area, 0);
    },
  };
}

describe('ploughing', () => {
  it('clears the snow down to the box on a pass 6 px above it, and heaps it in front', () => {
    const world = setup(24);
    const before = world.total();
    world.appear(420, BOX_TOP - 6);
    world.move(620, BOX_TOP - 6, 1);

    for (let x = 430; x <= 600; x += 3) expect(world.depthAt(x)).toBeLessThan(1);
    const ahead = Array.from({ length: 30 }, (_, index) => world.depthAt(620 + index * 3));
    // Measured: 24 px of snow became a heap 39 px high.
    expect(Math.max(...ahead)).toBeGreaterThan(32);
    expect(world.total()).toBeCloseTo(before, 0);
  });

  it('leaves the snow alone when the pointer passes well above it or over the text inside the box', () => {
    const world = setup(24);
    const before = world.box.field!.depth.slice();
    world.appear(420, BOX_TOP - 40);
    world.move(620, BOX_TOP - 40, 1);
    world.appear(420, BOX_TOP + 40);
    world.move(620, BOX_TOP + 40, 1);
    expect(world.box.field!.depth).toEqual(before);
  });

  it('throws no crumbs with spray 0, and does nothing with ploughSize 0', () => {
    const dry = setup(24, { spray: 0 });
    dry.appear(420, BOX_TOP - 10);
    dry.move(520, BOX_TOP - 10, 0.5);
    expect(dry.context.grains.count).toBe(0);

    const none = setup(24, { ploughSize: 0 });
    none.appear(420, BOX_TOP - 10);
    none.move(520, BOX_TOP - 10, 0.5);
    expect(none.depthAt(470)).toBe(24);
  });

  it('does not sweep a line to where a rested pointer reappears', () => {
    const world = setup(24);
    world.appear(420, BOX_TOP - 6);
    world.step(1);
    world.hand.move({ x: 900, y: BOX_TOP - 6, time: 30, kind: 'mouse' });
    world.hand.step(STEP);
    expect(world.depthAt(660)).toBe(24);
  });

  it('pushes while moving and not while resting', () => {
    const world = setup();
    world.appear(200, 200);
    world.move(260, 200, 0.2);
    expect(world.balls.pusher?.vx).toBeCloseTo(300, 0);
    // A 30 Hz screen sends one sample for two steps; the push lasts through both.
    world.step(STEP);
    expect(world.balls.pusher).not.toBeNull();
    world.step(0.1);
    expect(world.balls.pusher).toBeNull();
  });
});

describe('pressing', () => {
  it('counts a press within 6 px of snow, and no further', () => {
    const { hand } = setup(24);
    expect(hand.hit(600, BOX_TOP - 30)).toBe('snow');
    expect(hand.hit(600, BOX_TOP - 31)).toBeNull();
    expect(hand.hit(600, BOX_TOP + 6)).toBe('snow');
    expect(hand.hit(600, BOX_TOP + 40)).toBeNull();
    expect(hand.hit(100, BOX_TOP)).toBeNull();
  });

  it('leaves a press on a bare box to the page', () => {
    const world = setup(0);
    expect(world.press(600, BOX_TOP)).toBe(false);
    expect(world.balls.list).toHaveLength(0);
  });

  it('can press where the hovering mouse has just ploughed the snow away from under itself', () => {
    const world = setup(60);
    world.appear(500, BOX_TOP - 30);
    world.move(600, BOX_TOP - 30, 0.5);
    expect(world.press(600, BOX_TOP - 30)).toBe(true);
  });

  it('starts a small ball out of the snow, held under the pointer', () => {
    const world = setup(24);
    const before = world.total();
    expect(world.press(600, BOX_TOP - 20)).toBe(true);
    const [ball] = world.balls.list;
    expect(ball!.radius).toBeCloseTo(3, 0);
    expect(world.balls.grip).toMatchObject({ goalX: 600, goalY: BOX_TOP - 20 });
    expect(world.hand.cursor).toBe('grabbing');
    expect(world.total()).toBeCloseTo(before, 6);
  });

  it('shows an open hand over snow and a ball, and nothing elsewhere or after a finger lifts', () => {
    const world = setup(24);
    world.appear(600, BOX_TOP - 20);
    expect(world.hand.cursor).toBe('grab');
    world.appear(100, 100);
    expect(world.hand.cursor).toBe('none');

    world.use('touch');
    world.press(600, BOX_TOP - 20);
    world.release();
    expect(world.hand.cursor).toBe('none');
  });
});

describe('holding', () => {
  it('gathers 900 px² of snow a second while still, without making or losing any', () => {
    const world = setup(40);
    const before = world.total();
    world.press(600, BOX_TOP - 20);
    const ball = world.balls.list[0]!;
    const start = ball.area;
    ball.y = BOX_TOP - ball.radius;
    world.step(1);
    expect(ball.area - start).toBeGreaterThan(800);
    expect(ball.area - start).toBeLessThan(950);
    expect(world.total()).toBeCloseTo(before, 6);
  });

  it('never gathers a ball past the largest size', () => {
    const world = setup(60, { maxRadius: 10 });
    world.press(600, BOX_TOP - 20);
    world.step(3);
    expect(world.balls.list[0]!.radius).toBeLessThanOrEqual(10.01);
  });

  it('does not gather into a ball held up in the air', () => {
    const world = setup(24);
    world.press(600, BOX_TOP - 20);
    const ball = world.balls.list[0]!;
    const start = ball.area;
    ball.y = 100;
    world.step(1);
    expect(ball.area).toBe(start);
  });

  it('leaves gathering to the ball itself while moving', () => {
    const world = setup(24);
    world.press(400, BOX_TOP - 10);
    const ball = world.balls.list[0]!;
    const start = ball.area;
    world.move(800, BOX_TOP - 10, 1);
    expect(ball.area - start).toBeLessThan(20);
    expect(world.balls.grip!.goalX).toBe(800);
    expect(world.balls.pusher).toBeNull();
  });

  it('keeps the speed of a released ball, and takes it away on cancel', () => {
    const thrown = setup(24);
    thrown.press(600, BOX_TOP - 20);
    thrown.balls.list[0]!.vx = 500;
    thrown.release();
    expect(thrown.balls.grip).toBeNull();
    expect(thrown.balls.list[0]!.vx).toBe(500);

    const dropped = setup(24);
    dropped.press(600, BOX_TOP - 20);
    dropped.balls.list[0]!.vx = 500;
    dropped.hand.cancel();
    expect(dropped.balls.grip).toBeNull();
    expect(dropped.balls.list[0]!.vx).toBe(0);
  });

  it('does not push a ball it has just let go until the pointer has left it', () => {
    const world = setup(24);
    world.balls.add(600, 100, 3 * Math.PI * 20 * 20);
    world.appear(600, 100);
    world.press(600, 100);
    world.release();
    world.move(605, 100, STEP);
    expect(world.balls.pusher).toBeNull();
    world.move(700, 100, STEP);
    world.move(710, 100, STEP);
    expect(world.balls.pusher).not.toBeNull();
  });
});
