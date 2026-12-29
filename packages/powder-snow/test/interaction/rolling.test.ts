/** What a pointer does to snow and to a ball with no button down: it rolls a ball before it, and never sends it off. */
import { describe, expect, it } from 'vitest';
import type { Ball } from '../../src/model';
import { PRESET_NAMES, type PresetName } from '../../src/settings/presets';
import { resolveSettings } from '../../src/settings/resolve';
import type { World } from '../../src/world';
import { hand, makeWorld, run } from '../helpers';

const TOUCHABLE = PRESET_NAMES.filter((name) => resolveSettings(name).interactive);
const TOP = 400; // of the box
const FRAME = 1 / 60;

/** Still weather, and this much snow on the box. */
function still(startDepth: number, preset: PresetName = 'claude-style', changes = {}): World {
  const calm = { amount: 0, growth: 0, wind: 0, storm: 0, startDepth };
  const world = makeWorld({ ...resolveSettings(preset), ...calm, ...changes });
  run(world, 0.2);
  return world;
}

/** How a hand comes to a place: it sets off gently, and slows down before it is there. */
const reach = (share: number) => share ** 3 * (10 - 15 * share + 6 * share ** 2);

describe('a slow sweep through snow with no button down', () => {
  /** Sweeps from x 400 at this many px/s. */
  function sweep(pace: number, length: number, changes = {}) {
    const world = still(24, 'claude-style', changes);
    const mouse = hand(world);
    mouse.move(400, TOP - 6, 0);
    mouse.move(400 + length, TOP - 6, length / pace);
    return { world, mouse };
  }

  it.each([120, 200, 350])('rolls up one ball at %i px/s, which grows and stays in front of the pointer', (pace) => {
    const { world, mouse } = sweep(pace, 150);
    expect(world.balls.list).toHaveLength(1);
    const ball = world.balls.list[0]!;
    const before = ball.radius;
    mouse.move(750, TOP - 6, 200 / pace);
    expect(world.balls.list).toEqual([ball]);
    expect(ball.radius).toBeGreaterThan(before + 3);
    expect(ball.x - 750).toBeGreaterThan(0);
    expect(ball.x - 750).toBeLessThan(ball.radius + 12);
  });

  it.each([300, 400, 440])(
    'leaves no balls behind on the way when it sets off and stops gently, up to %i px/s',
    (pace) => {
      for (const from of [380, 420, 460, 500]) {
        const world = still(26);
        const mouse = hand(world);
        const seconds = (500 / pace) * 1.875; // so that it is as quick as this in the middle
        mouse.move(from, TOP - 12, 0);
        for (let time = FRAME; time <= seconds; time += FRAME) {
          mouse.move(from + 500 * reach(time / seconds), TOP - 12, FRAME);
        }
        run(world, 0.5);
        expect(world.balls.list).toHaveLength(1);
        expect(world.balls.list[0]!.x).toBeGreaterThan(from + 440);
      }
    },
  );

  it('makes no ball when it is quick, or short, or when `pickup` is 0', () => {
    expect(sweep(1200, 300).world.balls.list).toHaveLength(0);
    expect(sweep(200, 30).world.balls.list).toHaveLength(0);
    expect(sweep(200, 300, { pickup: 0 }).world.balls.list).toHaveLength(0);
  });

  it('leaves the ball where the hand stops, and where it turns back', () => {
    const { world, mouse } = sweep(200, 250);
    const ball = world.balls.list[0]!;
    const { x } = ball;
    run(world, 1);
    expect(Math.abs(ball.x - x)).toBeLessThan(6);
    expect(ball.held).toBe(false);
    mouse.move(500, TOP - 60, 0.5);
    expect(Math.abs(ball.x - x)).toBeLessThan(10);
  });

  it('gives a ball that a press then takes', () => {
    const { world, mouse } = sweep(200, 250);
    const ball = world.balls.list[0]!;
    expect(world.hand.cursor).toBe('grab');
    expect(mouse.press()).toBe(true);
    expect(world.balls.grip?.ball).toBe(ball);
    expect(world.hand.cursor).toBe('grabbing');
    mouse.move(650, 200, 0.4);
    expect(ball.y).toBeLessThan(260);
  });

  it('never makes more balls than `maxBalls`', () => {
    const { world, mouse } = sweep(200, 100, { maxBalls: 1 });
    mouse.move(400, TOP - 80, 0.2);
    mouse.move(700, TOP - 80, 0.4);
    mouse.move(700, TOP - 6, 0.3);
    mouse.move(850, TOP - 6, 0.8);
    expect(world.balls.list).toHaveLength(1);
  });
});

describe('a hand that reaches for a ball', () => {
  /** A ball of radius 14 lying on the box, and the hand's way to it. Returns whether a press at the end takes it. */
  function takes(preset: PresetName, startDepth: number, come: (ball: Ball, mouse: ReturnType<typeof hand>) => void) {
    const world = still(startDepth, preset);
    const mouse = hand(world);
    world.addBall(600, null, 14, 0, 0);
    run(world, 3);
    const ball = world.balls.list[0]!;
    come(ball, mouse);
    run(world, 0.15);
    mouse.press();
    return world.balls.grip?.ball === ball;
  }

  const from = (dx: number, dy: number, seconds: number) => (ball: Ball, mouse: ReturnType<typeof hand>) => {
    const { x, y } = ball; // where it is seen to lie as the hand sets off
    const steps = Math.round(seconds / FRAME);
    mouse.move(x + dx, y + dy, 0);
    for (let step = 1; step <= steps; step++) {
      const left = 1 - reach(step / steps);
      mouse.move(x + dx * left, y + dy * left, FRAME);
    }
  };

  const circling = (ball: Ball, mouse: ReturnType<typeof hand>) => {
    const { y } = ball;
    for (let step = 0; step <= 90; step++) {
      const wide = 70 * (1 - step / 90);
      const turn = (step / 90) * 4 * Math.PI;
      mouse.move(ball.x + wide * Math.cos(turn), Math.min(y + 6, ball.y + 0.6 * wide * Math.sin(turn)), FRAME);
    }
  };

  it.each(TOUCHABLE)('takes it in %s, from the side, from above and in circles', (preset) => {
    for (const depth of [0, 24]) {
      expect(takes(preset, depth, from(-250, 0, 0.4))).toBe(true);
      expect(takes(preset, depth, from(-250, 0, 1.2))).toBe(true);
      expect(takes(preset, depth, from(-200, -150, 0.5))).toBe(true);
      expect(takes(preset, depth, circling)).toBe(true);
    }
  });

  it('still takes it where it lay after drawing wide circles round it, even on ice', () => {
    const world = still(0, 'ice');
    const mouse = hand(world);
    world.addBall(600, null, 20, 0, 0);
    run(world, 2);
    const ball = world.balls.list[0]!;
    const { x, y } = ball;
    for (let step = 0; step <= 120; step++) {
      const turn = (step / 120) * 6 * Math.PI;
      mouse.move(x + 60 * Math.cos(turn), Math.min(TOP - 4, y + 30 * Math.sin(turn)), FRAME);
    }
    mouse.move(x, y, 0.2);
    expect(mouse.press()).toBe(true);
    expect(world.balls.grip?.ball).toBe(ball);
  });

  it('does not send it off with a quick swipe', () => {
    const world = still(0);
    const mouse = hand(world);
    world.addBall(600, null, 14, 0, 0);
    run(world, 1);
    mouse.move(400, TOP - 14, 0);
    mouse.move(800, TOP - 14, 0.2);
    run(world, 2);
    expect(Math.abs(world.balls.list[0]!.x - 600)).toBeLessThan(120);
  });
});
