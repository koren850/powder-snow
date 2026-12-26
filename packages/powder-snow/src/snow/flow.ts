/**
 * Slides (architecture, section 4.10). Each edge between two columns has a speed. A face steeper than snow can hang on
 * gives way: gravity along the slope speeds it up, friction brakes it, and the snow carries its speed with it. How much
 * of a column runs is what stands above the slope at which snow comes to rest, so a tall face goes as one and a small
 * heap only slumps. Heights are read from the top of the element and not from the page, so snow lies on a rounded end as it grew there.
 */
import { heightOf } from '../geometry';
import { clamp } from '../math';
import { CELL, GRAVITY, SHAKEN, type Settings, type SnowField } from '../model';
import { entryOf, isCovered, roomToEnter, takeable } from './around-balls';
import { faceTop, holdOf, holds } from './cohesion';
import { shift } from './field';
import { isPressed, startOf, stopOf } from './repose';

// Read once: the test runner looks an import up again at every call, and these are the hottest loops.
const height = heightOf;

// The pull of a slope s sideways is g·s / (1 + s²), which is what a block on it feels; at the edge of a cliff it is
// just what lets the edge drop as fast as a stone. The snow behind pushes too, so faces run a little faster than that.
const STEEP_SLOWS = 0.9; // power of (1 + s²)
// Moving snow takes this many times v² / 2g, the height it could climb, of what is under it along: so that a tongue
// runs out on ground too flat for it to have started there.
const DRAGS_ALONG = 2;
const TOP_SPEED = 600; // px/s, a few m/s at 150 px to the metre: air and the snow below hold a sluff there
const SUBSTEP = 1 / 240; // s; the fastest slide crosses less than one column in it
const MOST_LEAVING = 0.9; // of the moving part of a column in one substep
// A slide that moves less than this, px of depth in a substep, has stopped, unless it is only just starting: then it
// gains speed and has some thickness. Any less is a face that has all but settled.
const NEGLIGIBLE = 0.001;
const STARTING_GAIN = 0.02; // px/s in a substep
const STARTING_DEPTH = 0.1; // px
// Grains slower than this catch on each other where the face is no steeper than snow rests at, but for so many px of
// step. Without it a face would crawl for minutes with nothing to see.
const CATCHING = 5; // px/s
const EVEN = 0.1; // px, or more on very steep snow, where as much again hardly pulls: neighbours kept each other creeping
const KNOCKED = 0.9; // of its cohesion that snow just touched still has
const NONE: BrokenFace[] = [];

/** A face of frozen snow that has given way. */
export interface BrokenFace {
  high: number; // its top column
  low: number; // the next one down
  friction: number; // rise per px at which its snow comes to rest
}

/** An edge at which set snow has given way by itself, as columns. */
interface Failing {
  high: number;
  low: number;
}

/**
 * What one substep works out on its way, one value per column or per edge. An edge has the number of the column to its
 * left. `measure` fills it from the field, `speedUp` and `carry` read it, and nothing in it outlives the substep.
 */
interface Workspace {
  top: Float64Array; // height of each column's snow
  entry: Float64Array; // height that snow beside it must have to get in (snow/around-balls.ts)
  stop: Float64Array; // slope at which its snow comes to rest
  restFromLeft: Float64Array; // the highest it could lie at rest, as far as the snow to its left allows
  moving: Float64Array; // px of it that run when it moves
  speed: Float64Array; // px/s of each edge, as this substep will leave it
  flux: Float64Array; // px²/s over each edge as it was running, positive to the right
  crossing: Float64Array; // px of depth that go over each edge in this substep, positive to the right
  failing: Failing[];
}

function createWorkspace(columns: number): Workspace {
  const values = () => new Float64Array(columns);
  return {
    top: values(),
    entry: values(),
    stop: values(),
    restFromLeft: values(),
    moving: values(),
    speed: values(),
    flux: values(),
    crossing: values(),
    failing: [],
  };
}

// Shared by all fields and as long as the widest, so that sliding snow makes no garbage.
let shared = createWorkspace(0);

/** In how many parts, and of how many seconds each, the slides of `dt` seconds have to be worked out. */
export function substepsFor(settings: Settings, dt: number): { count: number; seconds: number } {
  // Gravity only sets the clock: free motion takes 1 / sqrt(g) as long, so on the moon the same slide runs the same
  // way, slower. The sliding itself is worked out as under gravity 1.
  const time = dt * Math.sqrt(settings.gravity);
  const count = Math.ceil(time / SUBSTEP - 1e-6);
  return { count, seconds: time / count };
}

/**
 * Runs the slides of one field for one substep. Returns whether any snow is `running`, whether some `moved`, and the
 * faces of frozen snow that gave way by themselves, not because a slide reached them: the caller has to break those.
 */
export function flow(
  field: SnowField,
  steepness: number,
  seconds: number,
): { running: boolean; moved: boolean; broken: BrokenFace[] } {
  if (shared.top.length < field.columns) shared = createWorkspace(field.columns);
  const space = shared;
  space.failing.length = 0;
  measure(field, steepness, space);
  const running = speedUp(field, steepness, seconds, space);
  const moved = running && carry(field, seconds, space);
  return { running, moved, broken: brokenFaces(field, steepness, space.failing) };
}

/** A face spread over several columns has as many edges that fail at once, and still breaks only once. */
function brokenFaces(field: SnowField, steepness: number, failing: readonly Failing[]): BrokenFace[] {
  if (failing.length === 0) return NONE;
  const faces = new Map<number, BrokenFace>(); // by top column
  for (const { high, low } of failing) {
    const friction = stopOf(field, high) * steepness;
    const top = faceTop(field, high, low, friction);
    faces.set(top, { high: top, low: top + low - high, friction });
  }
  return [...faces.values()];
}

/** Reads the columns, and works out how much of each runs and how much is running already. */
function measure(field: SnowField, steepness: number, space: Workspace): void {
  const { top, entry, stop, restFromLeft, moving, flux } = space;
  const { columns, ceiling, flow: speeds } = field;
  for (let column = 0; column < columns; column++) {
    top[column] = height(field, column);
    entry[column] = ceiling[column] === Infinity ? top[column]! : entryOf(field, column);
    stop[column] = stopOf(field, column) * steepness;
  }
  // The highest the snow could lie at rest with its neighbours as low as they are: a cone about every low point. A
  // ball that is full underneath is as good as ground at the height of its top.
  let rest = Infinity;
  for (let column = 0; column < columns; column++) {
    rest = Math.min(top[column]!, rest + stop[column]! * CELL);
    restFromLeft[column] = rest;
    rest = Math.max(rest, entry[column]! > top[column]! ? entry[column]! : 0);
  }
  rest = Infinity;
  for (let column = columns - 1; column >= 0; column--) {
    rest = Math.min(top[column]!, rest + stop[column]! * CELL);
    const fastest = Math.max(Math.abs(speeds[column]!), column > 0 ? Math.abs(speeds[column - 1]!) : 0);
    const dragged = (DRAGS_ALONG * fastest * fastest) / (2 * GRAVITY);
    const unstable = top[column]! - Math.min(restFromLeft[column]!, rest);
    moving[column] = Math.min(looseIn(field, column), unstable + dragged);
    rest = Math.max(rest, entry[column]! > top[column]! ? entry[column]! : 0);
  }
  for (let edge = 0; edge < columns - 1; edge++) {
    flux[edge] = speeds[edge]! * moving[speeds[edge]! > 0 ? edge : edge + 1]!;
  }
}

/** Px of a column that can slide: a pressed track stays while there is loose snow to take, and so does a ball's bed. */
function looseIn(field: SnowField, column: number): number {
  const depth = field.depth[column]!;
  const loose = isPressed(field, column) ? depth : depth - field.firm[column]!;
  return isCovered(field, column) ? Math.min(loose, takeable(field, column)) : loose;
}

/** Px that the snow stands higher left of an edge than right of it, negative if lower; 0 if neither can get across. */
function stepAt(edge: number, { top, entry }: Workspace): number {
  const right = top[edge]! - entry[edge + 1]!;
  return right > 0 ? right : Math.min(0, entry[edge]! - top[edge + 1]!);
}

/** Works out the new speed of every edge. Returns false if everything is at rest. */
function speedUp(field: SnowField, steepness: number, dt: number, space: Workspace): boolean {
  const { stop, moving, flux, speed: next } = space;
  const { flow: speeds, columns } = field;
  let running = false;
  for (let edge = 0; edge < columns - 1; edge++) {
    const speed = speeds[edge]!;
    const step = stepAt(edge, space);
    const before = edge > 0 ? speeds[edge - 1]! : 0;
    const after = edge < columns - 2 ? speeds[edge + 1]! : 0;
    const alone = Math.abs(before) <= SHAKEN && Math.abs(after) <= SHAKEN;
    next[edge] = 0;
    if (Math.abs(speed) <= SHAKEN && alone && stays(field, edge, step, speed !== 0, steepness, space)) continue;

    const slope = Math.abs(step) / CELL;
    const grip = (GRAVITY * dt) / (1 + slope * slope) ** STEEP_SLOWS;
    let pushed = speed + Math.sign(step) * slope * grip;
    // Snow that comes in from either side brings its own speed.
    const mass = (CELL * (moving[edge]! + moving[edge + 1]!)) / 2;
    if (mass > 0) {
      const fromLeft = edge > 0 ? (flux[edge - 1]! + flux[edge]!) / 2 : 0;
      const fromRight = edge < columns - 2 ? -(flux[edge]! + flux[edge + 1]!) / 2 : 0;
      if (fromLeft > 0) pushed += Math.min(1, (fromLeft * dt) / mass) * (before - speed);
      if (fromRight > 0) pushed += Math.min(1, (fromRight * dt) / mass) * (after - speed);
    }
    const friction = stop[pushed > 0 ? edge : edge + 1]! * grip;
    next[edge] = Math.sign(pushed) * clamp(Math.abs(pushed) - friction, 0, TOP_SPEED);
    const excess = Math.abs(step) - stop[step > 0 ? edge : edge + 1]! * CELL;
    const settled = excess < EVEN || (excess / CELL) * grip < 2 * STARTING_GAIN;
    if (settled && Math.abs(next[edge]!) < CATCHING) next[edge] = 0;
    running ||= next[edge] !== 0;
  }
  if (!running) speeds.fill(0);
  return running;
}

/** Whether an edge at rest, with nothing moving beside it, stays so. Between the two angles it hangs until touched. */
function stays(
  field: SnowField,
  edge: number,
  step: number,
  shaken: boolean,
  steepness: number,
  space: Workspace,
): boolean {
  // Bare and level ground, which is most of a page.
  if (step === 0) return true;
  const high = step > 0 ? edge : edge + 1;
  const low = edge + edge + 1 - high;
  const slope = Math.abs(step) / CELL;
  const start = startOf(field, high) * steepness;
  if (slope <= (shaken ? space.stop[high]! : start)) return true;
  if (field.hold <= 0) return false;
  // Frozen snow stands until it is too tall to; a slide that reaches it takes it along all the same.
  if (holds(field, high, low, start, shaken ? KNOCKED : 1)) return true;
  // Only a wall of set, unpressed snow that is too tall for itself, with somewhere to fall: a knock, a ball's pressed
  // wall and snow that leans on a ball just slide or stay.
  const breaks = !isPressed(field, high) && slope > start && holdOf(field, high) > field.hold / 2;
  if (breaks && field.ceiling[low]! === Infinity) space.failing.push({ high, low });
  return false;
}

/** Moves the snow at its new speeds. Returns whether any moved, or is about to. */
function carry(field: SnowField, dt: number, space: Workspace): boolean {
  const { moving, speed: next, crossing } = space;
  const { flow: speeds, columns } = field;
  // Past the last column there is no edge, and the space still holds what a wider field left there.
  crossing[columns - 1] = 0;
  for (let edge = 0; edge < columns - 1; edge++) {
    crossing[edge] = (next[edge]! * moving[next[edge]! > 0 ? edge : edge + 1]! * dt) / CELL;
  }
  for (let column = 0; column < columns; column++) {
    limit(crossing, column, -1, MOST_LEAVING * moving[column]!);
    if (field.ceiling[column] === Infinity) continue;
    const room = roomToEnter(field, column);
    // Room for less than what counts as moving is none, or a slide would set off into it and stop for ever.
    if (limit(crossing, column, 1, room < NEGLIGIBLE ? 0 : room)) {
      // Snow that finds no room stops.
      if (column > 0) next[column - 1] = Math.min(0, next[column - 1]!);
      next[column] = Math.max(0, next[column]!);
    }
  }
  let moved = false;
  for (let edge = 0; edge < columns - 1; edge++) {
    const amount = Math.abs(crossing[edge]!);
    const thick = amount > 0 && moving[next[edge]! > 0 ? edge : edge + 1]! > STARTING_DEPTH;
    const starting = thick && Math.abs(next[edge]!) > Math.abs(speeds[edge]!) + STARTING_GAIN;
    speeds[edge] = amount >= NEGLIGIBLE || starting ? next[edge]! : 0;
    moved ||= starting;
    if (amount < NEGLIGIBLE) continue;
    if (crossing[edge]! > 0) shift(field, edge, edge + 1, amount);
    else shift(field, edge + 1, edge, amount);
    moved = true;
  }
  return moved;
}

/** Scales down what crosses the two edges of a column out of it (`way` -1) or into it (1), to `most` px in all. */
function limit(crossing: Float64Array, column: number, way: -1 | 1, most: number): boolean {
  const left = column > 0 ? Math.max(0, way * crossing[column - 1]!) : 0;
  const right = Math.max(0, -way * crossing[column]!);
  if (left + right <= most) return false;
  const share = most / (left + right);
  if (left > 0) crossing[column - 1]! *= share;
  if (right > 0) crossing[column]! *= share;
  return true;
}

/** The speed, px/s, with which snow is running across the edge after `column`, positive to the right. */
export function speedAt(field: SnowField, settings: Settings, column: number): number {
  // Kept as under gravity 1, so the gravity of the world has still to be applied.
  return (field.flow[column] ?? 0) * Math.sqrt(settings.gravity);
}
