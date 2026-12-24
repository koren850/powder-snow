/** Sharp crests crumble, snow drops off ends, and the top slowly smooths itself (architecture, section 4.10). */
import { heightOf } from '../geometry';
import { CELL, STEP, type Settings, type SnowField, type Spill, type Surface } from '../model';
import { entryOf, isCovered, roomToEnter, takeable } from './around-balls';
import { harden, holdOf, holds } from './cohesion';
import { breakLip, dropBlock } from './cornice';
import { columnTop, columnX, markChanged, ownHeights, shift, trim } from './field';
import { flow, speedAt, substepsFor } from './flow';
import { hangOf, isPressed, REPOSE, reposeOf } from './repose';

// Read once: the test runner looks an import up again at every call, and these are the hottest loops.
const height = heightOf;

const SLIDE_SHARE = 0.25; // of the excess moved per pass: fast, without sloshing back
const CREST = 0.165; // px a column may stand above the line between its neighbours, so crests stay round
const SETTLED = 0.05; // px of excess too small to see; less than this is left alone
const MIN_CRUMB = 3; // px²; smaller amounts hang on, so the ends do not shed a stream of dust
const CREST_SPEED = 20; // px/s; how fast a crest crumbles under gravity 1, so that it never outruns a fall
const SPILL_SPEED = 15; // px/s outwards as snow tips off an end
const CRISP = 3 * CELL; // px of step between columns, steeper than any pile grows: a cut or broken face
const BUMP_REACH = 6; // columns to each side (18 px) that a bump is judged against
const CREEP = 2; // px²/s of diffusion: small bumps go in seconds, broad hills stay

/**
 * One step of lying snow in motion: slides run, sharp crests crumble, and snow past an end falls off. `portion` is
 * how much of 1/30 s passes: the world takes half on every step, because a face that moved on every second one
 * flickered. Rests `field.awake` once nothing moves, the ends included.
 */
export function slide(surface: Surface, settings: Settings, spill: Spill, portion = 1, checkEnds = true): void {
  const field = surface.field;
  if (!field || !field.awake) return;
  const dt = portion * 2 * STEP;
  let moved = runSlides(surface, settings, dt, spill);
  const most = CREST_SPEED * Math.sqrt(settings.gravity) * dt;
  moved = roundAllCrests(field, settings.steepness, portion, most) || moved;
  // Crumbs fall from the ends less often than snow slides, or they would be smaller and more.
  if (checkEnds) moved = tipOffEnds(surface, settings, spill) || moved;
  if (moved) field.version++;
  else if (checkEnds) field.awake = false;
}

/** Lets slides run for `dt` seconds, and faces of frozen snow break. Returns whether any snow slid. */
function runSlides(surface: Surface, settings: Settings, dt: number, spill: Spill): boolean {
  const { count, seconds } = substepsFor(settings, dt);
  let moved = false;
  let running = true;
  for (let substep = 0; substep < count && running; substep++) {
    const slid = flow(surface.field!, settings.steepness, seconds);
    running = slid.running;
    moved ||= slid.moved;
    // With no spray, as for a visitor who asks for less motion, a face just slides.
    if (settings.spray <= 0) continue;
    for (const { high, low, friction } of slid.broken) dropBlock(surface, high, low, friction, spill);
  }
  return moved;
}

/**
 * The same settling with no time to watch it in, for snow that is piled ahead: two passes in opposite directions, so
 * that snow moves alike to both sides.
 */
export function relax(surface: Surface, settings: Settings, spill: Spill): void {
  const field = surface.field;
  if (!field || !field.awake) return;
  let moved = false;
  for (let column = 0; column < field.columns - 1; column++) {
    moved = level(field, column, settings.steepness) || moved;
    moved = roundCrest(field, column, settings.steepness, 0.5, Infinity) || moved;
  }
  for (let column = field.columns - 2; column >= 0; column--) {
    moved = level(field, column, settings.steepness) || moved;
    moved = roundCrest(field, column, settings.steepness, 0.5, Infinity) || moved;
  }
  moved = tipOffEnds(surface, settings, spill) || moved;
  if (moved) field.version++;
  else field.awake = false;
}

/**
 * Lying snow slowly smooths itself, and freezes together. Only what is bumpier than the slope around it creeps, so that
 * hills stay and a slope does not drain over the end of an element.
 */
export function creep(surface: Surface, dt: number): void {
  const field = surface.field;
  if (!field) return;
  harden(field, dt);
  // Snow that is still sliding has not come to its shape yet.
  if (field.flow.some((speed) => speed !== 0)) return;
  const share = Math.min(0.25, (CREEP * dt) / (CELL * CELL)); // above 0.25 diffusion overshoots
  const heights = ownHeights(field);
  let largest = 0;
  for (let column = 0; column < field.columns - 1; column++) {
    const bump = share * bumpAt(field, heights, column);
    const [from, to] = bump > 0 ? [column, column + 1] : [column + 1, column];
    const amount = Math.min(Math.abs(bump), field.depth[from]!);
    if (amount > 0) shift(field, from, to, amount);
    largest = Math.max(largest, amount);
  }
  if (largest > SETTLED / 10) field.version++;
}

/** Px by which the snow falls more steeply after this column than round about, negative to the left; 0 if it keeps. */
function bumpAt(field: SnowField, heights: Float64Array, column: number): number {
  const step = heights[column]! - heights[column + 1]!;
  // What a ball stands in, and what lies on it, keeps its shape.
  if (step === 0 || field.ceiling[column]! < Infinity || field.ceiling[column + 1]! < Infinity) return 0;
  if (field.hold > 0 && isStanding(field, column)) return 0;
  const reach = Math.min(BUMP_REACH, column, field.columns - 2 - column);
  const around = (heights[column - reach]! - heights[column + 1 + reach]!) / (2 * reach + 1);
  const bump = step - around;
  return bump * step > 0 ? bump : 0;
}

/** Whether the step after this column is a face that frozen snow holds up, which does not creep away. */
function isStanding(field: SnowField, column: number): boolean {
  const step = height(field, column) - height(field, column + 1);
  const high = step > 0 ? column : column + 1;
  return Math.abs(step) > CRISP && Math.abs(step) <= holdOf(field, high);
}

/** Slides snow between a column and the next if the step between them is too steep. */
function level(field: SnowField, column: number, steepness: number): boolean {
  const right = height(field, column) - entryOf(field, column + 1);
  const left = height(field, column + 1) - entryOf(field, column);
  const high = right > left ? column : column + 1;
  const low = 2 * column + 1 - high;
  const excess = Math.max(left, right) - reposeOf(field, high) * steepness * CELL;
  if (excess <= SETTLED || holds(field, high, low, REPOSE * steepness)) return false;
  return move(field, high, low, excess * SLIDE_SHARE) > 0;
}

function roundAllCrests(field: SnowField, steepness: number, portion: number, most: number): boolean {
  let moved = false;
  for (let column = 0; column < field.columns - 1; column++) {
    moved = roundCrest(field, column, steepness, portion, most) || moved;
  }
  for (let column = field.columns - 2; column >= 0; column--) {
    moved = roundCrest(field, column, steepness, portion, most) || moved;
  }
  return moved;
}

/**
 * The top of loose snow that is bent more sharply than a soft mound crumbles outwards, to the sides that are lower,
 * `most` px at a time.
 */
function roundCrest(field: SnowField, column: number, steepness: number, portion: number, most: number): boolean {
  if (column < 1 || column >= field.columns - 1 || isPressed(field, column)) return false;
  // What a ball stands on is held down by it.
  if (field.ceiling[column]! < Infinity && !isCovered(field, column)) return false;
  const here = height(field, column);
  const left = entryOf(field, column - 1);
  const right = entryOf(field, column + 1);
  const excess = here - (left + right) / 2 - CREST * steepness; // wet snow holds a sharper crest than powder
  if (excess <= SETTLED) return false;
  // Frozen snow keeps a crisp edge for as long as it can hold the drop beside it.
  if (field.hold > 0 && here - Math.min(left, right) <= holdOf(field, column)) return false;
  const loose = field.depth[column]! - field.firm[column]!;
  const half = Math.min((Math.min(excess, loose) / 2) * portion, most);
  let moved = 0;
  // Never past level: a side raised above this column would hand the snow back, to and fro for ever.
  if (left < here - SETTLED) moved += move(field, column, column - 1, Math.min(half, (here - left) / 2));
  const lower = here - moved;
  if (right < lower - SETTLED) moved += move(field, column, column + 1, Math.min(half, (lower - right) / 2));
  return moved > 0;
}

/** Moves depth from one column to a neighbour, as far as there is room for it. Returns the depth moved. */
function move(field: SnowField, from: number, to: number, amount: number): number {
  const moved = Math.min(amount, takeable(field, from), roomToEnter(field, to));
  if (moved <= 0) return 0;
  shift(field, from, to, moved);
  return moved;
}

function tipOffEnds(surface: Surface, settings: Settings, spill: Spill): boolean {
  const field = surface.field!;
  if (surface.kind === 'ground') return false; // it has walls
  const { steepness } = settings;
  const last = field.columns - 1;
  const [leftWalled, rightWalled] = field.walled;
  const left = !leftWalled && tipOff(surface, 0, -1, steepness, -speedAt(field, settings, 0), spill);
  const right = !rightWalled && tipOff(surface, last, 1, steepness, speedAt(field, settings, last - 1), spill);
  return left || right;
}

/** Snow standing too steeply over an end of an element falls off as a crumb, with the speed of a slide behind it. */
function tipOff(
  surface: Surface,
  column: number,
  outwards: -1 | 1,
  steepness: number,
  speed: number,
  spill: Spill,
): boolean {
  const field = surface.field!;
  const step = reposeOf(field, column) * steepness * CELL + hangOf(field, column, steepness); // px that may stand over the end
  // A lip of frozen snow hangs on until it is too heavy, and then goes as one.
  if (field.hold > 0 && holdOf(field, column) > step) {
    return breakLip(surface, column, outwards, REPOSE * steepness, spill);
  }
  const excess = height(field, column) - step;
  // A ball at the very end raises the snow on it by far more than there is.
  const area = Math.min(excess * SLIDE_SHARE, takeable(field, column)) * CELL;
  if (area < MIN_CRUMB) return false;
  field.depth[column]! -= area / CELL;
  trim(field, column);
  const y = columnTop(surface, column);
  spill(columnX(surface, column) + outwards * CELL, y, area, outwards * Math.max(SPILL_SPEED, speed));
  markChanged(field);
  return true;
}
