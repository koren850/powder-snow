/** Builds and drives a world in tests, without a browser (architecture, section 10). */
import { STEP, type PointerSample, type Settings, type SurfaceSpec } from '../src/model';
import { resolveSettings } from '../src/settings/resolve';
import { totalArea } from '../src/snow/field';
import { World } from '../src/world';

/** For a simulation of minutes: its own time limit, as a busy machine is several times slower. */
export const LONG = { timeout: 180_000 };

const PAGE = { width: 1300, height: 900 };
// The size of the measured message box, in the middle of the page.
const BOX: SurfaceSpec = { id: 1, x: 320, y: 400, width: 656, height: 100, radius: 20, kind: 'surface', active: true };
const SEED = 1;

/** A page with one box and the ground, with no falling flakes unless `changes` asks for them. */
export function makeWorld(changes?: Partial<Settings>, seed = SEED): World {
  const world = new World(resolveSettings('claude-style', { amount: 0, ...changes }), seed);
  world.view = { x: 0, y: 0, ...PAGE };
  world.resize(PAGE.width, PAGE.height, true);
  world.setSurfaces([{ ...BOX }]);
  return world;
}

/** Runs whole steps. */
export function run(world: World, seconds: number): void {
  const steps = Math.round(seconds / STEP);
  for (let step = 0; step < steps; step++) world.step();
}

/**
 * A mouse. `move` travels in a straight line at an even speed, one sample before each step. With 0 seconds it jumps
 * there and no time passes; the hand still sees that as a movement. `press` and `release` act where it is.
 */
export function hand(world: World): {
  move(x: number, y: number, seconds: number): void;
  press(): boolean;
  release(): void;
} {
  let position = { x: 0, y: 0 };
  const sample = (): PointerSample => ({ ...position, time: world.age, kind: 'mouse' });

  return {
    move(x, y, seconds) {
      const from = position;
      const steps = Math.round(seconds / STEP);
      for (let step = 1; step <= steps; step++) {
        position = { x: from.x + ((x - from.x) * step) / steps, y: from.y + ((y - from.y) * step) / steps };
        world.hand.move(sample());
        world.step();
      }
      if (steps === 0) {
        position = { x, y };
        world.hand.move(sample());
      }
    },
    press: () => world.hand.down(sample()),
    release: () => world.hand.up(sample()),
  };
}

/** All snow in the world: lying, in balls and in the air (architecture, section 6.6). */
export function totalSnow(world: World): number {
  const lying = world.scene.surfaces.reduce((sum, surface) => sum + (surface.field ? totalArea(surface.field) : 0), 0);
  const waiting = [...world.balls.waiting.values()].flatMap(({ balls }) => balls);
  const inBalls = [...world.balls.list, ...waiting].reduce((sum, ball) => sum + ball.area, 0);
  const inTheAir = world.grains.area.subarray(0, world.grains.count).reduce((sum, area) => sum + area, 0);
  return lying + inBalls + inTheAir;
}
