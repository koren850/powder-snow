/** The playful presets: each has to do what its description promises, compared with the default. */
import { describe, expect, it } from 'vitest';
import type { Ball } from '../../src/model';
import type { PresetName } from '../../src/settings/presets';
import { PRESETS, PRESET_NAMES } from '../../src/settings/presets';
import { resolveSettings } from '../../src/settings/resolve';
import type { World } from '../../src/world';
import { hand, LONG, makeWorld, run, totalSnow } from '../helpers';

const MODES = ['ice', 'heavy', 'slow-motion', 'sand', 'blossom', 'embers'] as const;
const GROUND = 0;
const BOX = 1;
const BOX_TOP = 400;
const RADIUS = 14;

/** A page with nothing lying on it yet, unless `changes` says so. */
function bare(preset: PresetName, changes = {}): World {
  return makeWorld({ ...resolveSettings(preset), amount: 0, growth: 0, startDepth: 0, wind: 0, storm: 0, ...changes });
}

/** Lets a ball go this many px above the bare box. */
function dropped(world: World, height: number): Ball {
  world.addBall(640, BOX, RADIUS, 0, 0);
  const ball = world.balls.list[0]!;
  ball.y = ball.previousY = BOX_TOP - RADIUS - height;
  ball.asleep = false;
  return ball;
}

function survives(preset: PresetName, height: number): boolean {
  const world = bare(preset);
  dropped(world, height);
  run(world, 3);
  return world.balls.list.length === 1;
}

describe('every preset that can be touched', () => {
  const TOUCHABLE = PRESET_NAMES.filter((name) => resolveSettings(name).interactive);

  /** A press in deep snow, then a few seconds of rolling the ball to and fro. Returns how much its radius grew. */
  const grownInTheHand = (preset: PresetName) => {
    const world = bare(preset, { startDepth: 22 });
    world.setSurfaces([]);
    const mouse = hand(world);
    mouse.move(200, 885, 0);
    expect(mouse.press()).toBe(true);
    mouse.move(202, 885, 0.5);
    const ball = world.balls.list[0]!;
    const before = ball.radius;
    for (const x of [600, 250, 700]) mouse.move(x, 880, 1.2);
    return ball.radius - before;
  };

  it.each(TOUCHABLE)('%s lets a ball grow in the hand at least about as well as the default', (preset) => {
    expect(grownInTheHand(preset)).toBeGreaterThan(0.9 * grownInTheHand('claude-style'));
  });

  it.each(TOUCHABLE)('%s lets a free ball turn as it rolls, grow in snow, and come to rest', (preset) => {
    const world = bare(preset, { startDepth: 22 });
    world.setSurfaces([]);
    world.addBall(200, GROUND, 12, 200, 0);
    const ball = world.balls.list[0]!;
    const { angle, radius } = ball;
    run(world, 20);
    expect(ball.angle - angle).toBeGreaterThan(2);
    expect(ball.radius).toBeGreaterThan(radius + 0.5);
    expect(ball.asleep).toBe(true);
  });
});

describe('every mode', () => {
  it.each(MODES)('%s keeps the books of its snow, with a snowman and weather', LONG, (preset) => {
    const world = makeWorld({ ...resolveSettings(preset) });
    world.addSnowman(640, BOX, 3, 1);
    world.addBall(200, GROUND, 12, 300, 0);
    run(world, 60);
    expect(totalSnow(world)).toBeCloseTo(world.ledger.created - world.ledger.lost, 4);
  });

  it.each(MODES.filter((name) => name !== 'sand'))('%s lets a snowman stand for a minute', LONG, (preset) => {
    const world = makeWorld({ ...resolveSettings(preset), amount: 0 });
    world.addSnowman(640, BOX, 3, 1);
    run(world, 60);
    expect(world.balls.list.map((ball) => ball.level)).toEqual([1, 2, 3]);
  });

  it.each(MODES)('%s leaves nothing behind when the default comes back', (preset) => {
    const world = makeWorld(resolveSettings(preset));
    world.setSettings(resolveSettings('claude-style'));
    expect(world.settings).toEqual(resolveSettings('claude-style'));
  });
});

describe('ice', () => {
  const glided = (preset: PresetName, startDepth = 0) => {
    const world = bare(preset, { startDepth });
    world.setSurfaces([]);
    world.addBall(150, GROUND, 12, 100, 0);
    run(world, 20);
    const ball = world.balls.list[0]!;
    expect(ball.asleep).toBe(true); // slippery, but nothing glides for ever
    return ball.x - 150;
  };

  it('carries a ball several times as far as the default does', () => {
    expect(glided('ice')).toBeGreaterThan(3 * glided('claude-style'));
  });

  it('carries it furthest where nothing lies', () => {
    expect(glided('ice', 6)).toBeLessThan(glided('ice') / 2);
  });
});

describe('heavy', () => {
  it('drops a ball in about 1 / √2.5 of the time', () => {
    const steps = (preset: PresetName) => {
      const world = bare(preset);
      const ball = dropped(world, 90);
      let count = 0;
      while (ball.y < BOX_TOP - RADIUS - 1 && count < 200) {
        world.step();
        count++;
      }
      return count;
    };
    expect(steps('heavy') / steps('claude-style')).toBeCloseTo(1 / Math.sqrt(2.5), 1);
  });

  it('breaks a ball that the default lets live, but not one that is set down', () => {
    expect(survives('claude-style', 100)).toBe(true);
    expect(survives('heavy', 100)).toBe(false);
    expect(survives('heavy', 40)).toBe(true);
  });
});

describe('slow-motion', () => {
  it('only slows time: a drop looks the same after 1 / 0.3 of the time', () => {
    const fall = (preset: PresetName, seconds: number) => {
      const world = bare(preset, { toughness: 5 });
      const ball = dropped(world, 200);
      const frame = 1 / 60;
      for (let frames = Math.round(seconds / frame); frames > 0; frames--) world.advance(frame);
      return ball.y;
    };
    const { timeScale } = PRESETS['slow-motion'];
    const start = BOX_TOP - RADIUS - 200;
    const normal = fall('claude-style', 0.3) - start;
    expect(normal).toBeGreaterThan(50);
    // Within what a ball falls in one step at that moment.
    expect(Math.abs(fall('slow-motion', 0.3 / timeScale!) - start - normal)).toBeLessThan(10);
  });
});

describe('sand', () => {
  it('lets every stack fall apart', () => {
    const world = bare('sand');
    world.addSnowman(640, BOX, 3, 1);
    run(world, 5);
    expect(world.balls.bonds).toHaveLength(0);
    expect(world.balls.list.every((ball) => ball.level === 1)).toBe(true);
  });

  it('blows along in its wind, and is not stripped off a box in five minutes', LONG, () => {
    const world = makeWorld({ ...resolveSettings('sand'), amount: 0 });
    const { field } = world.scene.surfaces[BOX]!;
    let moved = 0;
    for (let second = 0; second < 300; second++) {
      run(world, 1);
      moved = Math.max(moved, ...field!.passing);
    }
    expect(moved).toBeGreaterThan(0);
    const mean = field!.depth.reduce((sum, depth) => sum + depth, 0) / field!.columns;
    expect(mean).toBeGreaterThan(10);
  });
});

describe('embers', () => {
  it('has ash too weak for a drop that snow survives', () => {
    expect(survives('claude-style', 60)).toBe(true);
    expect(survives('embers', 60)).toBe(false);
  });
});
