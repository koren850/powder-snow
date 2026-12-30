/**
 * Falling flakes. They are decoration: they ride the wind, vanish where they land and add no snow. The smallest are the
 * furthest off: those fall behind the elements and come out below them.
 */
import { highestOf, roundedTop } from '../../geometry';
import { LIP, topAt } from '../../snow/field';
import type { FlakeAir, Flakes, Rect, Scene, Settings, Surface } from '../../model';

const FLAKES_PER_PIXEL = 130 / 1e6; // calm and sparse, as measured
const STORM_FLAKES = 4; // a full storm has five times as many
const SMALLEST = 1; // px across, as measured
const LARGEST = 2.2; // px across, as measured
const FALL_BASE = 6; // px/s; with FALL_PER_SIZE this gives the measured 17 to 30 px/s
const FALL_PER_SIZE = 11; // px/s per px of size: bigger looks nearer, and falls faster
const RESPONSE_TIME = 0.12; // s for a flake to take up the air's speed: it falls near 1 m/s, so 1 m/s over g
const DRIFT_LOW = 1.3; // px/s; a flake's own sideways speed: with the sway and the eddies of still air it stays in
const DRIFT_HIGH = 2.3; // the measured -4 to 8
const SWAY_SPEED = 1; // px/s of side-to-side flutter at flutter 1
const SWAY_RATE = 1.6; // rad/s; one sway every four seconds
const FURTHEST_WIND = 0.75; // share of the wind's screen speed a smallest flake, the furthest off, shows
const FAR_SHARE = 0.3; // of the sizes, from the smallest, that fall behind elements: bare air below them looks cut out
const FAR_SIZE = SMALLEST + FAR_SHARE * (LARGEST - SMALLEST);
const ARRIVAL = 1.2; // s in which a flake that joins when the weather thickens grows from nothing, as if it came nearer
const MOST_JOINING = 0.04; // of the flakes there are, in one step, so that a storm thickens and does not switch on
const REPLACED = 0.5; // of the flakes that leave, as it thins out again: the rest of what the weather wants is there
const EDGE = 8; // px beyond the view, so a flake never pops in or out at the edge
const wind = { x: 0, y: 0 }; // filled anew for every flake, so that stepping allocates nothing

/** An element with the world y that nothing of it or of its snow is above: most flakes are higher, and skip it. */
interface Reachable {
  surface: Surface;
  highest: number;
}

export function createFlakes(capacity: number): Flakes {
  return {
    count: 0,
    x: new Float32Array(capacity),
    y: new Float32Array(capacity),
    vx: new Float32Array(capacity),
    vy: new Float32Array(capacity),
    size: new Float32Array(capacity),
    fullSize: new Float32Array(capacity),
    drift: new Float32Array(capacity),
    phase: new Float32Array(capacity),
    hidden: new Uint8Array(capacity),
    begun: false,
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
  const wanted = Math.min(countFor(view, settings), flakes.x.length);
  join(flakes, wanted, view, air, settings, random);
  const blend = 1 - Math.exp(-dt / RESPONSE_TIME);
  const reachable = surfacesInView(scene.surfaces, view);
  const moving = air.average !== 0;
  // Read once: there are thousands of flakes, and looking the arrays up for each costs a tenth of a storm's step.
  const { x, y, vx, vy, size, fullSize, drift, phase, hidden } = flakes;
  // Backwards, because removing a flake moves the last one into its place.
  for (let i = flakes.count - 1; i >= 0; i--) {
    const fromX = x[i]!;
    const fromY = y[i]!;
    const swayed = phase[i]! + SWAY_RATE * dt;
    phase[i] = swayed;
    const sway = SWAY_SPEED * settings.flutter * Math.sin(swayed);
    const full = fullSize[i]!;
    const grown = Math.min(full, size[i]! + (full * dt) / ARRIVAL);
    size[i] = grown;
    const near = nearness(grown);
    air.velocityAt(fromX, fromY, wind);
    const speedX = vx[i]! + (near * wind.x + drift[i]! + sway - vx[i]!) * blend;
    const speedY = vy[i]! + (near * wind.y + fallSpeed(grown, settings) - vy[i]!) * blend;
    vx[i] = speedX;
    vy[i] = speedY;

    const nextX = fromX + speedX * dt;
    const nextY = fromY + speedY * dt;
    const far = full < FAR_SIZE;
    const landed = lands(reachable, fromX, fromY, nextX, nextY, moving, far);
    // When the weather has thinned, fewer come than land or leave. If none came, the sky would empty from the top.
    const leaves = landed || !within(view, nextX, nextY);
    if (leaves && flakes.count > wanted && random() * flakes.count >= REPLACED * wanted) {
      remove(flakes, i);
      continue;
    }
    if (landed) spawn(flakes, i, view, view.y - EDGE, air, settings, random);
    else carryOn(flakes, i, nextX, nextY, view, moving, random);
    hidden[i] = far && isBehind(reachable, x[i]!, y[i]!) ? 1 : 0;
  }
}

function within(view: Rect, x: number, y: number): boolean {
  const aside = x < view.x - EDGE || x >= view.x + view.width + EDGE;
  return !aside && y >= view.y - EDGE && y < view.y + view.height + EDGE;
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

function countFor(view: Rect, settings: Settings): number {
  const weather = settings.amount * (1 + STORM_FLAKES * settings.storm);
  return Math.round(FLAKES_PER_PIXEL * view.width * view.height * weather);
}

/** Adds flakes all over the view until there are enough: at once in a new sky, gradually when the weather thickens. */
function join(
  flakes: Flakes,
  wanted: number,
  view: Rect,
  air: FlakeAir,
  settings: Settings,
  random: () => number,
): void {
  const most = flakes.begun ? Math.ceil(flakes.count * MOST_JOINING) || 1 : wanted;
  for (let left = Math.min(wanted - flakes.count, most); left > 0; left--) {
    const i = flakes.count++;
    spawn(flakes, i, view, view.y + random() * view.height, air, settings, random);
    if (flakes.begun) flakes.size[i] = 0;
  }
  flakes.begun ||= view.width * view.height > 0;
}

function remove(flakes: Flakes, i: number): void {
  const last = --flakes.count;
  const { x, y, vx, vy, size, fullSize, drift, phase, hidden } = flakes;
  for (const values of [x, y, vx, vy, size, fullSize, drift, phase, hidden]) values[i] = values[last]!;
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
  flakes.fullSize[i] = size;
  flakes.phase[i] = random() * 2 * Math.PI;
  flakes.drift[i] = DRIFT_LOW + (DRIFT_HIGH - DRIFT_LOW) * random();
  flakes.hidden[i] = 0;
  air.velocityAt(x, y, wind);
  flakes.vx[i] = nearness(size) * wind.x + flakes.drift[i]!;
  flakes.vy[i] = nearness(size) * wind.y + fallSpeed(size, settings);
}

function fallSpeed(size: number, settings: Settings): number {
  return (FALL_BASE + FALL_PER_SIZE * size) * settings.fallSpeed;
}

/** A small flake is one further off, so the same wind carries it less far across the screen. */
function nearness(size: number): number {
  return FURTHEST_WIND + (1 - FURTHEST_WIND) * ((size - SMALLEST) / (LARGEST - SMALLEST));
}

/** The elements a flake can meet: they all stay in the view, and a long page has hundreds outside it. */
function surfacesInView(surfaces: readonly Surface[], view: Rect): Reachable[] {
  const top = view.y - EDGE;
  const bottom = view.y + view.height + EDGE;
  // No snow is a whole view tall, so an element further down than that cannot reach up into it.
  return surfaces
    .filter(({ active, y, height }) => active && y + height > top && y - view.height < bottom)
    .map((surface) => ({ surface, highest: highestOf(surface) }));
}

/**
 * Whether a flake moving from (fromX, fromY) to (x, y) comes to rest on something: down on a top, or, riding the wind,
 * into a side or underside. In still air it passes in front, as does one already inside, as after the page moved. A
 * `far` one is behind the elements and lands on the ground alone.
 */
function lands(
  surfaces: readonly Reachable[],
  fromX: number,
  fromY: number,
  x: number,
  y: number,
  moving: boolean,
  far: boolean,
): boolean {
  for (const { surface, highest } of surfaces) {
    if (y < highest) continue;
    if (far && surface.kind !== 'ground') continue;
    if (x < surface.x - LIP || x > surface.x + surface.width + LIP) continue;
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

/** Whether an element, or the snow lying on it, covers this point. */
function isBehind(surfaces: readonly Reachable[], x: number, y: number): boolean {
  for (const { surface, highest } of surfaces) {
    if (y < highest || y >= surface.y + surface.height) continue;
    if (surface.field ? y > topAt(surface, x) : inside(surface, x, y)) return true;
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
