/** A still scene made by hand, to judge the drawing without the physics. Run `npx vite dev` in this package. */
import { noise } from '../src/math';
import { areaForRadius } from '../src/geometry';
import type { Ball, Surface } from '../src/model';
import { createRenderer } from '../src/render/renderer';
import { themeFor } from '../src/render/theme';
import { resolveSettings } from '../src/settings/resolve';
import { createField } from '../src/snow/field';
import type { World } from '../src/world';

const WIDTH = 900;
const HEIGHT = 560;

function surface(id: number, x: number, y: number, width: number, radius: number, kind: 'surface' | 'ground'): Surface {
  return { id, x, y, width, height: 103, radius, kind, active: true, field: createField(width, radius) };
}

const box = surface(1, 120, 260, 656, 20, 'surface');
const ground = surface(0, 0, HEIGHT, WIDTH, 0, 'ground');
for (const [target, deepest] of [
  [box, 46],
  [ground, 100],
] as const) {
  const field = target.field!;
  for (let column = 0; column < field.columns; column++) {
    const x = field.start + column * 3;
    const fromEnd = Math.min(x - field.start, target.width - field.start - x);
    const rise = target === box ? Math.min(1, Math.max(0, fromEnd) / 45) ** 0.6 : 1;
    const hills = target === box ? 1 + 0.2 * noise(3, x / 150) : 0.55 + 0.5 * Math.abs((2 * x) / WIDTH - 1);
    field.depth[column] = deepest * rise * hills + (target === box && fromEnd < 10 ? 3 : 0);
  }
}

let nextId = 1;
function ball(x: number, y: number, radius: number, level = 1, support = 1): Ball {
  const id = nextId++;
  const still = { vx: 0, vy: 0, spin: 0, held: false, asleep: true, calmFor: 1 };
  return {
    id,
    x,
    y,
    angle: id,
    previousX: x,
    previousY: y,
    previousAngle: id,
    radius,
    level,
    support,
    seed: id * 0.37,
    area: areaForRadius(radius),
    mass: radius ** 3,
    inertia: 1,
    ...still,
  };
}

const topOfBox = (x: number) => box.y - box.field!.depth[Math.round((x - box.x + 6) / 3)]!;
const on = (x: number, radius: number) => ball(x, topOfBox(x) - radius * 0.86, radius);
const above = (below: Ball, radius: number, lean: number) =>
  ball(
    below.x + Math.sin(lean) * (below.radius + radius) * 0.9,
    below.y - Math.cos(lean) * (below.radius + radius) * 0.9,
    radius,
    below.level + 1,
  );

const bottom = on(300, 30);
const middle = above(bottom, 22, 0.05);
const small = on(520, 22);
const balls = [
  bottom,
  middle,
  above(middle, 16, 0.1),
  small,
  above(small, 14, -0.2),
  on(420, 14),
  on(640, 32),
  on(700, 7),
  ball(820, 330, 20, 1, -1),
];

const count = 120;
const flakes = {
  count,
  x: new Float32Array(count),
  y: new Float32Array(count),
  vx: new Float32Array(count),
  vy: new Float32Array(count),
  size: new Float32Array(count),
  phase: new Float32Array(count),
};
for (let index = 0; index < count; index++) {
  flakes.x[index] = (index * 397.3) % WIDTH;
  flakes.y[index] = (index * 211.7) % HEIGHT;
  flakes.size[index] = 1 + 1.2 * ((index * 0.618) % 1);
}
const grains = {
  count: 12,
  x: new Float32Array(12),
  y: new Float32Array(12),
  vx: new Float32Array(12),
  vy: new Float32Array(12),
  area: new Float32Array(12),
};
for (let index = 0; index < 12; index++) {
  grains.x[index] = 560 + index * 5;
  grains.y[index] = 180 + ((index * 37) % 25);
  grains.area[index] = 3 + index;
}

const settings = resolveSettings('claude-style');
const world = {
  scene: { surfaces: [ground, box], width: WIDTH, height: HEIGHT },
  balls: { list: balls },
  flakes,
  grains,
  settings,
  reducedMotion: false,
  age: 0,
} as unknown as World;

const light = location.search.includes('light');
document.documentElement.classList.toggle('light', light);
const canvas = document.querySelector('canvas')!;
const renderer = createRenderer(canvas)!;
canvas.style.width = `${WIDTH}px`;
canvas.style.height = `${HEIGHT}px`;
renderer.resize(WIDTH, HEIGHT, Math.min(devicePixelRatio, 2));
renderer.setTheme(themeFor(settings, !light));
renderer.draw(world, { x: 0, y: 0, width: WIDTH, height: HEIGHT }, 1);
