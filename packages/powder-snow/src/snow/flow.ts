/**
 * Slides (architecture, section 4.10). Each edge between two columns has a speed. A face steeper than snow can hang on
 * gives way: gravity along the slope speeds it up, friction brakes it, and the snow carries its speed with it. How much
 * of a column runs is what stands above the slope at which snow comes to rest, so a tall face goes as one and a small
 * heap only slumps. Slopes are read from `depth`, so snow lies on a rounded end as it grew there.
 */
import { heightOf, lyingOn } from '../geometry';
import { clamp } from '../math';
import { CELL, GRAVITY, SHAKEN, type Settings, type SnowField, type Spill, type Surface } from '../model';
import { faceTop, holdOf, holds } from './cohesion';
import { columnTop, columnX, entryOf, isCovered, roomToEnter, shift, trim } from './field';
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
const EVEN = 0.1; // px
const TUMBLE_SPEED = 60; // px/s above which grains break from a running face and bounce down it ahead of the rest
const GRAIN_AREA = 6; // px² thrown to each side every 1/30 s at spray 1
const HOP_SHARE = 0.3; // of the slide's speed that a grain leaves with: it skips down the face rather than flying over it
const FACE_BELOW = 8; // columns, 24 px, over which the face must go on for grains to be thrown down it
const LEAST_FACE_DEPTH = 8; // px of snow there
const KNOCKED = 0.9; // of its cohesion that snow just touched still has

/** Hears of a face of frozen snow that has given way: its top column, the next one down, and its friction. */
export type Broke = (high: number, low: number, friction: number) => void;

/** Working space for one field at a time, reused so that sliding snow makes no garbage. */
function createSpace(columns: number) {
  const values = () => new Float64Array(columns);
  return {
    top: values(), // height of each column's snow
    entry: values(), // height that snow beside it must have to get in (snow/field.ts)
    stop: values(), // slope at which its snow comes to rest
    moving: values(), // px of it that run when it moves
    speed: values(), // px/s of each edge, as this substep will leave it
    flux: values(), // over each edge, positive to the right: px²/s before the step, then px of depth in it
  };
}
let space = createSpace(0);
/** The edges of set snow that gave way by themselves in this substep. */
const failing: { high: number; low: number }[] = [];

/**
 * Runs the slides of one field for `dt` seconds. Returns true if any snow moved.
 *
 * Gravity only sets the clock: free motion takes 1 / sqrt(g) as long, so on the moon the same slide runs the same way,
 * slower. The sliding itself is worked out as under gravity 1.
 *
 * `broke` hears of every face of frozen snow that gives way by itself, not because a slide reached it.
 */
export function flow(field: SnowField, settings: Settings, dt: number, broke?: Broke): boolean {
  if (space.top.length < field.columns) space = createSpace(field.columns);
  const time = dt * Math.sqrt(settings.gravity);
  const substeps = Math.ceil(time / SUBSTEP - 1e-6);
  let moved = false;
  let running = true;
  for (let substep = 0; substep < substeps && running; substep++) {
    measure(field, settings.steepness);
    failing.length = 0;
    running = speedUp(field, settings.steepness, time / substeps);
    if (running) moved = carry(field, time / substeps) || moved;
    // Only now: `carry` moves what `measure` found, and must find it still there.
    if (broke) breakFaces(field, settings.steepness, broke);
  }
  return moved;
}

/** A face spread over several columns has as many edges that fail at once, and still breaks only once. */
function breakFaces(field: SnowField, steepness: number, broke: Broke): void {
  const faces = new Map<number, Parameters<Broke>>(); // by top column, all found before the first one falls
  for (const { high, low } of failing) {
    const friction = stopOf(field, high) * steepness;
    const top = faceTop(field, high, low, friction);
    faces.set(top, [top, top + low - high, friction]);
  }
  for (const face of faces.values()) broke(...face);
}

/** Reads the columns, and works out how much of each runs and how much is running already. */
function measure(field: SnowField, steepness: number): void {
  const { top, entry, stop, moving, flux } = space;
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
    moving[column] = rest;
    rest = Math.max(rest, entry[column]! > top[column]! ? entry[column]! : 0);
  }
  rest = Infinity;
  for (let column = columns - 1; column >= 0; column--) {
    rest = Math.min(top[column]!, rest + stop[column]! * CELL);
    const fastest = Math.max(Math.abs(speeds[column]!), column > 0 ? Math.abs(speeds[column - 1]!) : 0);
    const dragged = (DRAGS_ALONG * fastest * fastest) / (2 * GRAVITY);
    const unstable = top[column]! - Math.min(moving[column]!, rest);
    moving[column] = Math.min(looseIn(field, column), unstable + dragged);
    rest = Math.max(rest, entry[column]! > top[column]! ? entry[column]! : 0);
  }
  for (let edge = 0; edge < columns - 1; edge++) {
    flux[edge] = speeds[edge]! * moving[speeds[edge]! > 0 ? edge : edge + 1]!;
  }
  // Past the last column there is no edge, and the space still holds what a wider field left there.
  flux[columns - 1] = 0;
}

/** Px of a column that can slide: a pressed track stays while there is loose snow to take, and so does a ball's bed. */
function looseIn(field: SnowField, column: number): number {
  const depth = field.depth[column]!;
  const loose = isPressed(field, column) ? depth : depth - field.firm[column]!;
  return isCovered(field, column) ? Math.min(loose, lyingOn(field, column)) : loose;
}

/** Px that the snow stands higher left of an edge than right of it, negative if lower; 0 if neither can get across. */
function stepAt(edge: number): number {
  const { top, entry } = space;
  const right = top[edge]! - entry[edge + 1]!;
  return right > 0 ? right : Math.min(0, entry[edge]! - top[edge + 1]!);
}

/** Works out the new speed of every edge. Returns false if everything is at rest. */
function speedUp(field: SnowField, steepness: number, dt: number): boolean {
  const { stop, moving, flux, speed: next } = space;
  const { flow: speeds, columns } = field;
  let running = false;
  for (let edge = 0; edge < columns - 1; edge++) {
    const speed = speeds[edge]!;
    const step = stepAt(edge);
    const before = edge > 0 ? speeds[edge - 1]! : 0;
    const after = edge < columns - 2 ? speeds[edge + 1]! : 0;
    const alone = Math.abs(before) <= SHAKEN && Math.abs(after) <= SHAKEN;
    next[edge] = 0;
    if (Math.abs(speed) <= SHAKEN && alone && stays(field, edge, step, speed !== 0, steepness)) continue;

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
    const settled = Math.abs(step) - stop[step > 0 ? edge : edge + 1]! * CELL < EVEN;
    if (settled && Math.abs(next[edge]!) < CATCHING) next[edge] = 0;
    running ||= next[edge] !== 0;
  }
  if (!running) speeds.fill(0);
  return running;
}

/** Whether an edge at rest, with nothing moving beside it, stays so. Between the two angles it hangs until touched. */
function stays(field: SnowField, edge: number, step: number, shaken: boolean, steepness: number): boolean {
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
  if (breaks && field.ceiling[low]! === Infinity) failing.push({ high, low });
  return false;
}

/** Moves the snow at its new speeds. Returns true unless everything has stopped. */
function carry(field: SnowField, dt: number): boolean {
  const { moving, speed: next, flux } = space;
  const { flow: speeds, columns } = field;
  for (let edge = 0; edge < columns - 1; edge++) {
    flux[edge] = (next[edge]! * moving[next[edge]! > 0 ? edge : edge + 1]! * dt) / CELL;
  }
  for (let column = 0; column < columns; column++) {
    limit(column, -1, MOST_LEAVING * moving[column]!);
    if (field.ceiling[column]! < Infinity && limit(column, 1, roomToEnter(field, column))) {
      // Snow that finds no room stops.
      if (column > 0) next[column - 1] = Math.min(0, next[column - 1]!);
      next[column] = Math.max(0, next[column]!);
    }
  }
  let moved = false;
  for (let edge = 0; edge < columns - 1; edge++) {
    const amount = Math.abs(flux[edge]!);
    const thick = amount > 0 && moving[next[edge]! > 0 ? edge : edge + 1]! > STARTING_DEPTH;
    const starting = thick && Math.abs(next[edge]!) > Math.abs(speeds[edge]!) + STARTING_GAIN;
    speeds[edge] = amount >= NEGLIGIBLE || starting ? next[edge]! : 0;
    moved ||= starting;
    if (amount < NEGLIGIBLE) continue;
    if (flux[edge]! > 0) shift(field, edge, edge + 1, amount);
    else shift(field, edge + 1, edge, amount);
    moved = true;
  }
  return moved;
}

/** Scales down what crosses the two edges of a column out of it (`way` -1) or into it (1), to `most` px in all. */
function limit(column: number, way: -1 | 1, most: number): boolean {
  const { flux } = space;
  const left = column > 0 ? Math.max(0, way * flux[column - 1]!) : 0;
  const right = Math.max(0, -way * flux[column]!);
  if (left + right <= most) return false;
  const share = most / (left + right);
  if (left > 0) flux[column - 1]! *= share;
  if (right > 0) flux[column]! *= share;
  return true;
}

/** The speed, px/s, with which snow is running across the edge after `column`, positive to the right. */
export function speedAt(field: SnowField, settings: Settings, column: number): number {
  // Kept as under gravity 1, so the gravity of the world has still to be applied.
  return (field.flow[column] ?? 0) * Math.sqrt(settings.gravity);
}

/**
 * A few grains leap off the fastest part of a slide on each side and hop on down it, which is what makes it read as
 * snow. Only where the face goes on below them, so that none land in the bare track beside a ploughed heap.
 */
export function throwGrains(surface: Surface, settings: Settings, spill: Spill): void {
  const field = surface.field;
  if (!field || !field.awake || settings.spray <= 0) return;
  // Each side for itself, or the grains of a heap that slides both ways would all fly off one of them.
  throwFrom(surface, settings, spill, -1);
  throwFrom(surface, settings, spill, 1);
}

function throwFrom(surface: Surface, settings: Settings, spill: Spill, downhill: -1 | 1): void {
  const field = surface.field!;
  const edge = fastestEdge(field, downhill);
  if (edge < 0) return;
  const column = downhill > 0 ? edge : edge + 1;
  const area = Math.min(GRAIN_AREA * settings.spray, field.depth[column]! * CELL);
  field.depth[column]! -= area / CELL;
  trim(field, column);
  const x = columnX(surface, column) + downhill * CELL;
  spill(x, columnTop(surface, column) - CELL, area, HOP_SHARE * speedAt(field, settings, edge));
  field.version++;
}

/** The edge where snow runs fastest towards `downhill` on a face that goes on, if fast enough to throw grains; or -1. */
function fastestEdge(field: SnowField, downhill: -1 | 1): number {
  const { flow: speeds, columns } = field;
  let fastest = -1;
  let speed = TUMBLE_SPEED;
  const goesOn = (below: number) => below >= 0 && below < columns && height(field, below) >= LEAST_FACE_DEPTH;
  for (let edge = 0; edge < columns - 1; edge++) {
    if (speeds[edge]! * downhill <= speed || (height(field, edge) - height(field, edge + 1)) * downhill <= 0) continue;
    if (!goesOn((downhill > 0 ? edge : edge + 1) + downhill * FACE_BELOW)) continue;
    fastest = edge;
    speed = speeds[edge]! * downhill;
  }
  return fastest;
}
