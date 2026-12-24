/** Falling flakes. They are decoration: they ride the wind, vanish where they land and add no snow. */
import { roundedTop } from '../../geometry';
import { LIP, topAt } from '../../snow/field';
import type { FlakeAir, Flakes, Rect, Scene, Settings, Surface } from '../../model';

const FLAKES_PER_PIXEL = 130 / 1e6; // calm and sparse, as measured
const STORM_FLAKES = 4; // a full storm has five times as many
const SMALLEST = 1; // px across, as measured
const LARGEST = 2.2; // px across, as measured
const FALL_BASE = 6; // px/s; with FALL_PER_SIZE this gives the measured 17 to 30 px/s
const FALL_PER_SIZE = 11; // px/s per px of size: bigger looks nearer, and falls faster
const RESPONSE_TIME = 0.12; // s for a flake to take up the air's speed: it falls near 1 m/s, so 1 m/s over g
const DRIFT_LOW = -3; // px/s; a flake's own sideways speed, which with the sway stays in the measured -4 to 8
const DRIFT_HIGH = 7;
const SWAY_SPEED = 1; // px/s of side-to-side flutter at flutter 1
const SWAY_RATE = 1.6; // rad/s; one sway every four seconds
const GOLDEN_STEP = 0.618034; // spreads the flakes' own drifts evenly without storing them
const FURTHEST_WIND = 0.75; // share of the wind's screen speed a smallest flake, the furthest off, shows
const EDGE = 8; // px beyond the view, so a flake never pops in or out at the edge
const wind = { x: 0, y: 0 }; // filled anew for every flake, so that stepping allocates nothing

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
  air: FlakeAir,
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
    const size = flakes.size[i]!;
    const near = nearness(size);
    air.velocityAt(x, y, wind);
    const vx = flakes.vx[i]! + (near * wind.x + ownDrift(i) + sway - flakes.vx[i]!) * blend;
    const vy = flakes.vy[i]! + (near * wind.y + fallSpeed(size, settings) - flakes.vy[i]!) * blend;
    flakes.vx[i] = vx;
    flakes.vy[i] = vy;

    const nextX = x + vx * dt;
    const nextY = y + vy * dt;
    const moving = wind.x !== 0 || wind.y !== 0;
    if (lands(reachable, x, y, nextX, nextY, moving)) {
      spawn(flakes, i, view, view.y - EDGE, air, settings, random);
    } else {
      carryOn(flakes, i, nextX, nextY, view, moving, random);
    }
  }
}

/**
 * Leaving one side of the view brings a flake in at the other, which keeps the sky full while the page scrolls.
 * Moving air is not the same at both sides, so it then comes in anywhere along that edge, or streaks would form.
 */
function carryOn(
  flakes: Flakes,
  i: number,
  x: number,
  y: number,
  view: Rect,
  moving: boolean,
  random: () => number,
): void {
  const left = view.x - EDGE;
  const top = view.y - EDGE;
  const width = view.width + 2 * EDGE;
  const height = view.height + 2 * EDGE;
  const outAside = x < left || x >= left + width;
  const outAbove = y < top || y >= top + height;
  flakes.x[i] = outAside ? wrap(x, left, width) : x;
  flakes.y[i] = outAbove ? wrap(y, top, height) : y;
  // After a jump of the view a flake is out both ways, and stays where wrapping puts it, as the others do.
  if (!moving || outAside === outAbove) return;
  if (outAside) flakes.y[i] = view.y + random() * view.height;
  else flakes.x[i] = view.x + random() * view.width;
}

/** Adds or drops flakes until there are as many as the view and the weather call for. */
function matchCount(flakes: Flakes, view: Rect, air: FlakeAir, settings: Settings, random: () => number): void {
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
  air: FlakeAir,
  settings: Settings,
  random: () => number,
): void {
  const x = view.x + random() * view.width;
  const size = SMALLEST + (LARGEST - SMALLEST) * random();
  flakes.x[i] = x;
  flakes.y[i] = y;
  flakes.size[i] = size;
  flakes.phase[i] = random() * 2 * Math.PI;
  air.velocityAt(x, y, wind);
  flakes.vx[i] = nearness(size) * wind.x + ownDrift(i);
  flakes.vy[i] = nearness(size) * wind.y + fallSpeed(size, settings);
}

function fallSpeed(size: number, settings: Settings): number {
  return (FALL_BASE + FALL_PER_SIZE * size) * settings.fallSpeed;
}

function ownDrift(i: number): number {
  return DRIFT_LOW + (DRIFT_HIGH - DRIFT_LOW) * ((i * GOLDEN_STEP) % 1);
}

/** A small flake is one further off, so the same wind carries it less far across the screen. */
function nearness(size: number): number {
  return FURTHEST_WIND + (1 - FURTHEST_WIND) * ((size - SMALLEST) / (LARGEST - SMALLEST));
}

/** The tops a flake can cross: they all stay in the view, and a long page has hundreds of elements outside it. */
function surfacesInView(surfaces: readonly Surface[], view: Rect): Surface[] {
  const top = view.y - EDGE;
  const bottom = view.y + view.height + EDGE;
  // No snow is a whole view tall, so an element further down than that cannot reach up into it.
  return surfaces.filter((surface) => surface.y + surface.radius + 1 > top && surface.y - view.height < bottom);
}

/**
 * Whether a flake moving from (fromX, fromY) to (x, y) comes to rest on something: down on a top, or, riding the wind,
 * into a side or underside. In still air it passes in front, as does one already inside, as after the page moved.
 */
function lands(
  surfaces: readonly Surface[],
  fromX: number,
  fromY: number,
  x: number,
  y: number,
  moving: boolean,
): boolean {
  for (const surface of surfaces) {
    if (!surface.active || x < surface.x - LIP || x > surface.x + surface.width + LIP) continue;
    // No top is lower than the rounded corners, so a flake already past them cannot cross it.
    if (fromY < surface.y + surface.radius + 1) {
      const top = surface.field ? topAt(surface, x) : surface.y;
      // Only a crossing counts: flakes are drawn over the page, so one already below a top keeps falling.
      if (fromY < top && y >= top) return true;
    }
    if (moving && inside(surface, x, y) && !inside(surface, fromX, fromY)) return true;
  }
  return false;
}

function inside(surface: Surface, x: number, y: number): boolean {
  if (surface.kind === 'ground' || y >= surface.y + surface.height) return false;
  const along = x - surface.x;
  return along > 0 && along < surface.width && y > surface.y + roundedTop(surface.width, surface.radius, along);
}

function wrap(value: number, low: number, length: number): number {
  const offset = (value - low) % length;
  return low + (offset < 0 ? offset + length : offset);
}
