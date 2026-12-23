/** Falling flakes. They are decoration: they ride the wind, vanish where they land and add no snow. */
import { LIP, topAt } from '../../snow/field';
import type { Air, Flakes, Rect, Scene, Settings, Surface } from '../../model';

const FLAKES_PER_PIXEL = 130 / 1e6; // calm and sparse, as measured
const STORM_FLAKES = 4; // a full storm has five times as many
const SMALLEST = 1; // px across, as measured
const LARGEST = 2.2; // px across, as measured
const FALL_BASE = 6; // px/s; with FALL_PER_SIZE this gives the measured 17 to 30 px/s
const FALL_PER_SIZE = 11; // px/s per px of size: bigger looks nearer, and falls faster
const RESPONSE_TIME = 0.4; // s for a flake to take up the speed of the air around it
const DRIFT_LOW = -3; // px/s; a flake's own sideways speed, which with the sway stays in the measured -4 to 8
const DRIFT_HIGH = 7;
const SWAY_SPEED = 1.2; // px/s of side-to-side flutter at flutter 1
const SWAY_RATE = 1.6; // rad/s; one sway every four seconds
// Gusts only vary sideways, so flakes all reading the same one would gather into upright stripes.
const GUST_SPREAD = 900; // px of different gust readings, more than one broad swell
const SHIFT_STEP = 0.754878; // a second even spread, independent of the drifts
const GOLDEN_STEP = 0.618034; // spreads the flakes' own drifts evenly without storing them
const EDGE = 8; // px beyond the view, so a flake never pops in or out at the edge

export function createFlakes(capacity: number): Flakes {
  return {
    count: 0,
    x: new Float32Array(capacity),
    y: new Float32Array(capacity),
    vx: new Float32Array(capacity),
    vy: new Float32Array(capacity),
    size: new Float32Array(capacity),
    phase: new Float32Array(capacity),
  };
}

export function stepFlakes(
  flakes: Flakes,
  dt: number,
  view: Rect,
  air: Air,
  scene: Scene,
  settings: Settings,
  random: () => number,
): void {
  matchCount(flakes, view, air, settings, random);
  const blend = 1 - Math.exp(-dt / RESPONSE_TIME);
  const reachable = surfacesInView(scene.surfaces, view);
  for (let i = 0; i < flakes.count; i++) {
    const x = flakes.x[i]!;
    const y = flakes.y[i]!;
    const phase = flakes.phase[i]! + SWAY_RATE * dt;
    flakes.phase[i] = phase;
    const sway = SWAY_SPEED * settings.flutter * Math.sin(phase);
    const vx = flakes.vx[i]! + (air.speedAt(x, y, gustShift(i)) + ownDrift(i) + sway - flakes.vx[i]!) * blend;
    const vy = flakes.vy[i]! + (fallSpeed(flakes.size[i]!, settings) - flakes.vy[i]!) * blend;
    flakes.vx[i] = vx;
    flakes.vy[i] = vy;

    const nextX = x + vx * dt;
    const nextY = y + vy * dt;
    if (lands(reachable, nextX, y, nextY)) {
      spawn(flakes, i, view, view.y - EDGE, air, settings, random);
    } else {
      // Leaving one side brings it in at the other, which keeps the sky full while the page scrolls.
      flakes.x[i] = wrap(nextX, view.x - EDGE, view.width + 2 * EDGE);
      flakes.y[i] = wrap(nextY, view.y - EDGE, view.height + 2 * EDGE);
    }
  }
}

/** Adds or drops flakes until there are as many as the view and the weather call for. */
function matchCount(flakes: Flakes, view: Rect, air: Air, settings: Settings, random: () => number): void {
  const weather = settings.amount * (1 + STORM_FLAKES * settings.storm);
  const wanted = Math.round(FLAKES_PER_PIXEL * view.width * view.height * weather);
  const target = Math.min(wanted, flakes.x.length);
  for (let i = flakes.count; i < target; i++) {
    spawn(flakes, i, view, view.y + random() * view.height, air, settings, random);
  }
  flakes.count = target;
}

/** Puts a new flake at height `y`, already moving with the air. */
function spawn(
  flakes: Flakes,
  i: number,
  view: Rect,
  y: number,
  air: Air,
  settings: Settings,
  random: () => number,
): void {
  const x = view.x + random() * view.width;
  const size = SMALLEST + (LARGEST - SMALLEST) * random();
  flakes.x[i] = x;
  flakes.y[i] = y;
  flakes.size[i] = size;
  flakes.phase[i] = random() * 2 * Math.PI;
  flakes.vx[i] = air.speedAt(x, y, gustShift(i)) + ownDrift(i);
  flakes.vy[i] = fallSpeed(size, settings);
}

function fallSpeed(size: number, settings: Settings): number {
  return (FALL_BASE + FALL_PER_SIZE * size) * settings.fallSpeed;
}

function ownDrift(i: number): number {
  return DRIFT_LOW + (DRIFT_HIGH - DRIFT_LOW) * ((i * GOLDEN_STEP) % 1);
}

function gustShift(i: number): number {
  return GUST_SPREAD * ((i * SHIFT_STEP) % 1);
}

/** The tops a flake can cross: they all stay in the view, and a long page has hundreds of elements outside it. */
function surfacesInView(surfaces: readonly Surface[], view: Rect): Surface[] {
  const top = view.y - EDGE;
  const bottom = view.y + view.height + EDGE;
  // No snow is a whole view tall, so an element further down than that cannot reach up into it.
  return surfaces.filter((surface) => surface.y + surface.radius + 1 > top && surface.y - view.height < bottom);
}

/** Whether a flake moving from height `fromY` to `toY` comes down on the top of something. */
function lands(surfaces: readonly Surface[], x: number, fromY: number, toY: number): boolean {
  for (const surface of surfaces) {
    // No top is lower than the rounded corners, so a flake already past them cannot cross it.
    if (!surface.active || fromY >= surface.y + surface.radius + 1) continue;
    if (x < surface.x - LIP || x > surface.x + surface.width + LIP) continue;
    const top = surface.field ? topAt(surface, x) : surface.y;
    // Only a crossing counts: flakes are drawn over the page, so one already below a top keeps falling.
    if (fromY < top && toY >= top) return true;
  }
  return false;
}

function wrap(value: number, low: number, length: number): number {
  const offset = (value - low) % length;
  return low + (offset < 0 ? offset + length : offset);
}
