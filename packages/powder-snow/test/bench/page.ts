/**
 * The frame benchmark's side in the browser: two fixed scenes, each frame one simulation step and one draw, timed apart.
 * Run by scripts/bench.mjs.
 */
import { STEP, type SurfaceSpec } from '../../src/model';
import { createRenderer } from '../../src/render/renderer';
import { themeFor } from '../../src/render/theme';
import { resolveSettings } from '../../src/settings/resolve';
import { World } from '../../src/world';

const VIEW = { x: 0, y: 0, width: 1440, height: 900 };
const BOXES: SurfaceSpec[] = [
  { id: 1, x: 392, y: 420, width: 656, height: 103, radius: 20, kind: 'surface', active: true },
  { id: 2, x: 60, y: 640, width: 320, height: 80, radius: 12, kind: 'surface', active: true },
  { id: 3, x: 1080, y: 250, width: 300, height: 80, radius: 12, kind: 'surface', active: true },
];
const BALLS = 60;
const WARM_UP = 30; // steps before the first measured frame
const FRAMES = 180;
const POINTER_SPEED = 600; // px/s, a brisk hand

export type SceneName = 'storm' | 'plough';
export interface Times {
  step: number[]; // ms per frame
  draw: number[];
  balls: number; // left at the end, to check that the scene is the one that was meant
}

declare global {
  interface Window {
    bench: (name: SceneName) => Times;
  }
}

function build(name: SceneName): World {
  const changes =
    name === 'storm'
      ? { maxBalls: 100, toughness: 5, reducedMotion: 'ignore' as const }
      : { startDepth: 30, reducedMotion: 'ignore' as const };
  const world = new World(resolveSettings(name === 'storm' ? 'blizzard' : 'claude-style', changes), 1);
  world.view = VIEW;
  world.resize(VIEW.width, VIEW.height, true);
  world.setSurfaces(BOXES.map((box) => ({ ...box })));
  if (name === 'storm') for (let i = 0; i < BALLS; i++) world.addBall(30 + i * 23, null, 10, 0, 0);
  else world.pile(8);
  return world;
}

/** Back and forth between two ends at an even speed. */
function swing(seconds: number, from: number, to: number): number {
  const along = ((seconds * POINTER_SPEED) / (to - from)) % 2;
  return from + (to - from) * (along <= 1 ? along : 2 - along);
}

// The painters pace their repaints by the clock: frames run back to back here, so the clock is the frame count.
const realNow = performance.now.bind(performance);
let frameTime = 0;
performance.now = () => frameTime;

const canvas = document.querySelector('canvas')!;
const renderer = createRenderer(canvas)!;

window.bench = (name) => {
  const world = build(name);
  renderer.resize(VIEW.width, VIEW.height, devicePixelRatio);
  renderer.setTheme(themeFor(world.settings, true));
  const context = canvas.getContext('2d')!;
  const times: Times = { step: [], draw: [], balls: 0 };
  for (let frame = -WARM_UP; frame < FRAMES; frame++) {
    frameTime += STEP * 1000;
    const seconds = (frame + WARM_UP) * STEP;
    // The top of the middle box, then down on the ground, with the button held for the second half there.
    const onBox = frame < FRAMES / 2;
    const sample = {
      x: swing(seconds, 360, 1080),
      y: onBox ? BOXES[0]!.y - 10 : VIEW.height - 20,
      time: world.age,
      kind: 'mouse' as const,
    };
    const start = realNow();
    world.hand.move(sample);
    if (frame === (FRAMES * 3) / 4) world.hand.down(sample);
    world.step();
    world.events.length = 0;
    const stepped = realNow();
    renderer.draw(world, VIEW, 1);
    context.getImageData(0, 0, 1, 1); // waits for the pixels, so that their cost is counted
    const drawn = realNow();
    if (frame < 0) continue;
    times.step.push(stepped - start);
    times.draw.push(drawn - stepped);
  }
  times.balls = world.balls.list.length;
  return times;
};
