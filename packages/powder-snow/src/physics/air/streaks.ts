/**
 * Blowing snow as it is seen: grains hopping along lying snow ("saltation") and spindrift streaming off the downwind
 * end of an element. They are emitted in proportion to what the wind carries (`SnowField.passing`), which is where
 * the snow itself is kept account of, so they hold none.
 */
import { noise, smoothstep } from '../../math';
import {
  CELL,
  GRAVITY,
  type Air,
  type Ball,
  type FlakeAir,
  type Rect,
  type Scene,
  type Settings,
  type Streaks,
  type Surface,
  type Velocity,
} from '../../model';
import { isBlowing } from '../../snow/drift';
import { columnAt, columnTop, columnX, LIP, topAt } from '../../snow/field';
import { Bins } from './bins';

// Scale: gravity of 1500 px/s² makes 1 m about 150 px, so a real grain's hop can be shown at its true size.
const HOP = { least: 1, spread: 11 }; // px high: saltating snow hops 1 to 10 cm, mostly low
const RESPONSE_TIME = 0.2; // s for a grain to take up the air's speed: heavier than a flake, lighter than a crumb
const LAUNCH = { least: 0.35, spread: 0.4 }; // share of the air's speed as a grain leaves the snow
const BOUNCE_CHANCE = 0.65; // that a grain coming down hops on, rather than stopping in the snow
const BOUNCE_LIFT = 0.75; // of the speed it came down with
const HOPPING_LIFE = 0.9; // s at most
const FLOATING_LIFE = { least: 0.25, spread: 0.9 }; // s: spindrift thins out within about a metre or two
const SETTLING = 45; // px/s; fine blown snow sinks at about 0.3 m/s
const TURBULENCE = 45; // px/s; the largest random kick a floating grain gets in one step, so that a plume billows
// Grains seen go as the square root of the snow carried: the eye reads a thin drift long before it is a heavy one.
const PER_CARRIED = 0.16; // grains a second from one column, for the root of each px²/s passing over it
const PER_PLUME = 10; // the same for the whole plume off the end of an element
const MOST_CARRIED = 400; // px²/s past which there are no more grains to see, or a storm would be a white sheet
const PLUME_KICK = 90; // px/s upwards at most, as grains leave an edge
const STREAMER = { length: 130, quiet: 0.35, loud: 2.2 }; // blowing snow runs in snakes about a metre apart
const STREAMER_SPEED = 0.7; // of the wind
const MARGIN = 60; // px beyond the view that still gets grains, so none appear at its edge
const STEADIEST_WIND = 45; // px/s; in calmer air than this nothing is lifted, whatever was carried before

const air: Velocity = { x: 0, y: 0 };

export function createStreaks(capacity: number): Streaks {
  return {
    count: 0,
    x: new Float32Array(capacity),
    y: new Float32Array(capacity),
    vx: new Float32Array(capacity),
    vy: new Float32Array(capacity),
    life: new Float32Array(capacity),
    home: new Array<Surface | null>(capacity).fill(null),
  };
}

/** Moves the grains in the air and lets the wind lift more. */
export function stepStreaks(
  streaks: Streaks,
  dt: number,
  view: Rect,
  wind: Air & FlakeAir,
  scene: Scene,
  settings: Settings,
  balls: readonly Ball[],
  random: () => number,
): void {
  if (streaks.count > 0) move(streaks, dt, view, wind, scene, settings, balls, random);
  if (isBlowing(wind, settings)) emit(streaks, dt, view, wind, scene, random);
}

function emit(streaks: Streaks, dt: number, view: Rect, wind: Air, scene: Scene, random: () => number): void {
  // Fewer as the store fills, so that the surfaces share it instead of the first taking all.
  const share = (1 - streaks.count / streaks.x.length) * dt;
  const travelled = STREAMER_SPEED * wind.travelled;
  for (const surface of scene.surfaces) {
    const field = surface.field;
    if (!field || !surface.active) continue;
    // No snow stands a view's height above what it lies on.
    if (surface.y < view.y - MARGIN || surface.y - view.height > view.y + MARGIN) continue;
    const origin = surface.x + field.start;
    const first = Math.max(0, Math.floor((view.x - MARGIN - origin) / CELL));
    const end = Math.min(field.columns, Math.ceil((view.x + view.width + MARGIN - origin) / CELL));
    let due = random(); // a start by chance, so that grains come as often as they should from few columns too
    let burst = 1;
    for (let column = first; column < end; column++) {
      // A streamer is far longer than a few columns.
      if (column === first || column % 8 === 0) burst = streamer(columnX(surface, column) - travelled, surface.id);
      if (field.depth[column]! <= 0) continue;
      due += Math.sqrt(Math.min(MOST_CARRIED, field.passing[column]!)) * PER_CARRIED * burst * share;
      for (; due >= 1; due--) hop(streaks, surface, column, view, wind, random);
    }
    if (surface.kind !== 'ground') plume(streaks, surface, share, view, wind, random);
  }
}

function streamer(x: number, seed: number): number {
  return STREAMER.quiet + STREAMER.loud * smoothstep(0, 0.6, noise(seed, x / STREAMER.length));
}

/** Grains above or below the view would only take the places of ones that show. */
function shows(y: number, view: Rect): boolean {
  return y > view.y - MARGIN && y < view.y + view.height + MARGIN;
}

function hop(streaks: Streaks, surface: Surface, column: number, view: Rect, wind: Air, random: () => number): void {
  const x = columnX(surface, column) + CELL * (random() - 0.5);
  const y = columnTop(surface, column);
  if (!shows(y, view)) return;
  const speed = wind.speedAt(x, y);
  if (Math.abs(speed) < STEADIEST_WIND) return;
  const height = HOP.least + HOP.spread * random() ** 2;
  const lift = Math.sqrt(2 * GRAVITY * height);
  const vx = speed * (LAUNCH.least + LAUNCH.spread * random());
  add(streaks, x, y - 0.5, vx, -lift, HOPPING_LIFE, surface);
}

/** Spindrift: what the wind still carries at the downwind end of an element streams out past it. */
function plume(streaks: Streaks, surface: Surface, share: number, view: Rect, wind: Air, random: () => number): void {
  if (!shows(surface.y, view)) return;
  const field = surface.field!;
  const downwind = wind.speedAt(surface.x + surface.width / 2, surface.y - 1) < 0 ? -1 : 1;
  const column = downwind === 1 ? field.columns - 1 : 0;
  let due = random() + Math.sqrt(Math.min(MOST_CARRIED, field.passing[column]!)) * PER_PLUME * share - 1;
  for (; due >= 0; due--) {
    // Off anywhere along the rounded end, not all from one point.
    const back = random() * Math.min(surface.radius + LIP, surface.width / 2);
    const x = columnX(surface, column) - downwind * back;
    const y = topAt(surface, x) - 1 - 3 * random();
    const speed = wind.speedAt(x, y);
    if (Math.abs(speed) < STEADIEST_WIND) continue;
    const life = FLOATING_LIFE.least + FLOATING_LIFE.spread * random() ** 2;
    add(streaks, x, y, speed * (0.5 + 0.5 * random()), -PLUME_KICK * random(), life, null);
  }
}

function add(streaks: Streaks, x: number, y: number, vx: number, vy: number, life: number, home: Surface | null): void {
  if (streaks.count === streaks.x.length) return;
  const i = streaks.count++;
  streaks.x[i] = x;
  streaks.y[i] = y;
  streaks.vx[i] = vx;
  streaks.vy[i] = vy;
  streaks.life[i] = life;
  streaks.home[i] = home;
}

function move(
  streaks: Streaks,
  dt: number,
  view: Rect,
  wind: Air & FlakeAir,
  scene: Scene,
  settings: Settings,
  balls: readonly Ball[],
  random: () => number,
): void {
  const blend = 1 - Math.exp(-dt / RESPONSE_TIME);
  const fall = GRAVITY * settings.gravity * dt;
  const byColumn = new Bins<Ball>();
  byColumn.file(balls, (ball) => [ball.x - ball.radius, ball.x + ball.radius]);
  const { x, y, vx, vy, life } = streaks; // read once, as there are hundreds of grains
  // Backwards, because removing a grain moves the last one into its place.
  for (let i = streaks.count - 1; i >= 0; i--) {
    const home = streaks.home[i]!;
    if (home) {
      vx[i] = vx[i]! + (wind.speedAt(x[i]!, y[i]!) - vx[i]!) * blend;
      vy[i] = vy[i]! + fall;
    } else {
      // Floating fine snow goes where the flakes do: with the curls, round elements and into swirls.
      wind.velocityAt(x[i]!, y[i]!, air);
      vx[i] = vx[i]! + (air.x - vx[i]!) * blend + TURBULENCE * (random() - 0.5);
      vy[i] = vy[i]! + (air.y + SETTLING * settings.gravity - vy[i]!) * blend + TURBULENCE * (random() - 0.5);
    }
    x[i] = x[i]! + vx[i]! * dt;
    y[i] = y[i]! + vy[i]! * dt;
    life[i] = life[i]! - dt;

    const gone =
      life[i]! <= 0 ||
      x[i]! < view.x - MARGIN ||
      x[i]! > view.x + view.width + MARGIN ||
      (home ? stops(streaks, i, home, random) : landed(streaks, i, scene)) ||
      inBall(byColumn.at(x[i]!), x[i]!, y[i]!);
    if (gone) remove(streaks, i);
  }
}

/** Lets a hopping grain come down: it hops on, or stays in the snow. Past the end of its surface it floats. */
function stops(streaks: Streaks, i: number, home: Surface, random: () => number): boolean {
  if (!home.active) return true;
  const x = streaks.x[i]!;
  const column = columnAt(home, x);
  if (column < 0) {
    streaks.home[i] = null;
    return false;
  }
  const top = columnTop(home, column);
  if (streaks.y[i]! < top || streaks.vy[i]! < 0) return false;
  // Past where the snow ends on a rounded corner the air carries it off.
  if (home.kind !== 'ground' && home.field!.depth[column]! <= 0) {
    streaks.home[i] = null;
    return false;
  }
  if (random() >= BOUNCE_CHANCE) return true;
  streaks.y[i] = top - 0.5;
  streaks.vy[i] = -streaks.vy[i]! * BOUNCE_LIFT * (0.5 + random());
  return false;
}

function landed(streaks: Streaks, i: number, scene: Scene): boolean {
  const x = streaks.x[i]!;
  const y = streaks.y[i]!;
  for (const surface of scene.surfaces) {
    if (!surface.active || x < surface.x - LIP || x > surface.x + surface.width + LIP) continue;
    if (surface.kind !== 'ground' && y >= surface.y + surface.height) continue;
    const top = surface.field ? topAt(surface, x) : surface.y;
    if (y > top) return true;
  }
  return false;
}

function inBall(balls: readonly Ball[], x: number, y: number): boolean {
  for (const ball of balls) {
    const dx = x - ball.x;
    if (dx > ball.radius || dx < -ball.radius) continue;
    if (dx * dx + (y - ball.y) ** 2 < ball.radius * ball.radius) return true;
  }
  return false;
}

function remove(streaks: Streaks, i: number): void {
  const last = --streaks.count;
  streaks.x[i] = streaks.x[last]!;
  streaks.y[i] = streaks.y[last]!;
  streaks.vx[i] = streaks.vx[last]!;
  streaks.vy[i] = streaks.vy[last]!;
  streaks.life[i] = streaks.life[last]!;
  streaks.home[i] = streaks.home[last]!;
}
