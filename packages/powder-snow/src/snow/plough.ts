/** The pointer sweeping snow aside (architecture, section 5). */
import { heightOf } from '../geometry';
import { clamp } from '../math';
import { CELL, GRAVITY, type Spill, type Surface } from '../model';
import { addSnow, columnAt, columnX, heightsOf, LIP, takeAbove, topAt } from './field';
import { bankArea, pourBank } from './heap';

// The share of the cut snow that flies, at spray 1. What decides it is v² / (g d): the energy of the moving snow
// against that of lifting it over its own depth d. Below 1 snow only rides up and falls back; far above, much of it
// is cast. The most and the halfway point are choices: no measurement of snow was found.
const MOST_THROWN = 0.3;
const HALF_THROWN = 7; // v² / (g d) at which half of the most flies: 500 px/s in 24 px of snow
const MIN_CRUMB = 1; // px²; less than this is not worth throwing
const SPRAY_SPEED = 60; // px/s forwards, so crumbs come down on the heap ahead
const DEEPEST_BITE = 48; // px below the snow as it was: in deep ground snow the pointer ploughs a furrow, not a canyon
// How high the bank stands above the snow it is pushed into: BANK_LIP + growth * sqrt(area of the bank). The lip and
// the growth on an element give the measured 39 px heap from a short push through 24 px; the ground, which has no
// measurement to keep, lets a long push build a real hill.
const BANK_LIP = 4;
const BANK_GROWTH = 0.24;
const GROUND_GROWTH = 0.45;
const BOW_FILL = 1.2; // length times height of a bow wave over its area: it holds two thirds of the box around it
const TALLEST_PILE_UP = 1.7; // times its usual height, against the end of an element
// Rise per px of the bank against the blade: nearly upright while pushed, it slumps back once the push ends.
const AGAINST_BLADE = 2.5;
const WALL_BANK = 250; // px from the side of the page over which snow pushed into it is spread
const LONGEST_JUMP = 4; // radii between two cuts of one stroke

/** One run of the pointer in one direction, over one field. */
interface Stroke {
  direction: -1 | 1;
  x: number;
  before: Float64Array; // the heights as the stroke found them
  uncut: Float64Array; // and how much of that the pointer has not yet cut
}

const strokes = new WeakMap<object, Stroke>();

/** How the pointer is moving, beyond where it is. */
export interface Motion {
  speed?: number; // px/s; without it the snow flies as at the usual speed of a hand
  steepness?: number;
}

/**
 * Cuts a disc's lower edge through the snow, at one position along the pointer's path. `direction` is the way the
 * pointer moves, 0 for straight up or down, and `spray` the setting. Returns the area moved.
 */
export function plough(
  surface: Surface,
  x: number,
  y: number,
  radius: number,
  direction: -1 | 0 | 1,
  spray: number,
  spill: Spill,
  { speed, steepness = 1 }: Motion = {},
): number {
  if (!surface.field) return 0;
  const stroke = strokeAt(surface, x, radius, direction);
  const { moved, fresh, deepest } = cutDisc(surface, x, y, radius, stroke);
  if (moved <= 0) return 0;

  // Only snow met for the first time flies: the bank is cut again with every step, and would be thrown over and over.
  let sprayed = fresh * clamp(thrownShare(speed, deepest) * spray, 0, 1);
  if (sprayed < MIN_CRUMB) sprayed = 0;
  const sides: readonly (-1 | 1)[] = direction === 0 ? [-1, 1] : [direction];
  for (const side of sides) {
    const front = x + side * radius;
    push(surface, stroke.before, front, side, (moved - sprayed) / sides.length, x, y, steepness, spill);
    if (sprayed > 0) {
      // Off the bank ahead of the face: the column at the face itself may still be empty, and throws low.
      const lip = front + side * CELL;
      spill(lip, Math.min(y, topAt(surface, lip)) - CELL, sprayed / sides.length, side * SPRAY_SPEED);
    }
  }
  return moved;
}

/** Forgets the stroke, so that the next cut takes the snow as it finds it. */
export function endStroke(surface: Surface): void {
  if (surface.field) strokes.delete(surface.field);
}

function strokeAt(surface: Surface, x: number, radius: number, direction: -1 | 0 | 1): Stroke {
  const field = surface.field!;
  let stroke = strokes.get(field);
  if (
    !stroke ||
    stroke.before.length !== field.columns ||
    Math.abs(x - stroke.x) > LONGEST_JUMP * radius ||
    (direction !== 0 && direction !== stroke.direction)
  ) {
    stroke = { direction: direction || 1, x, before: heightsOf(field), uncut: heightsOf(field) };
    strokes.set(field, stroke);
  }
  stroke.x = x;
  return stroke;
}

function thrownShare(speed: number | undefined, depth: number): number {
  if (speed === undefined) return MOST_THROWN / 2;
  const energy = speed ** 2 / (GRAVITY * Math.max(depth, CELL));
  return (MOST_THROWN * energy) / (energy + HALF_THROWN);
}

/** Lays what was cut in front of the disc, and lets what finds no room there fall. */
function push(
  surface: Surface,
  before: Float64Array,
  front: number,
  direction: -1 | 1,
  area: number,
  x: number,
  y: number,
  steepness: number,
  spill: Spill,
): void {
  if (area <= 0) return;
  const under = columnAt(surface, clamp(x, columnX(surface, 0), columnX(surface, surface.field!.columns - 1)));
  const left = pourBank(surface, {
    from: front,
    direction,
    area,
    floor: heightOf(surface.field!, under),
    before,
    height: bankHeight(surface, before, front, direction, area, steepness),
    lean: AGAINST_BLADE,
  });
  if (left <= 0) return;
  if (surface.kind !== 'ground') return spillOverEnd(surface, direction, y, left, spill);
  // Against the side of the page there is nowhere to fall: it banks up broadly there.
  const wall = direction > 0 ? surface.x + surface.width - CELL : surface.x + CELL;
  const refused = addSnow(surface, wall, left, WALL_BANK);
  if (refused > 0) spill(front, y, refused, -direction * SPRAY_SPEED);
}

/** What the bank would have held past the end of an element falls from there, not back onto the bank. */
export function spillOverEnd(surface: Surface, direction: -1 | 1, y: number, area: number, spill: Spill): void {
  const end = direction > 0 ? surface.x + surface.width + LIP : surface.x - LIP;
  spill(end + direction * CELL, Math.min(y, surface.y), area, direction * SPRAY_SPEED);
}

/**
 * How far above the snow it is pushed into the bank stands, px: the more it holds, the higher, but only as its square
 * root, and most of the new snow goes into its length.
 */
export function bankHeight(
  surface: Surface,
  before: Float64Array,
  front: number,
  direction: -1 | 1,
  area: number,
  steepness: number,
): number {
  const growth = surface.kind === 'ground' ? GROUND_GROWTH : BANK_GROWTH;
  const load = area + bankArea(surface, before, front, direction);
  const height = (BANK_LIP + growth * Math.sqrt(load)) * Math.sqrt(steepness);
  if (surface.kind === 'ground') return height;
  // Short of room before the end of an element it stands somewhat higher, rather than pour over the end from afar.
  const end = direction > 0 ? surface.x + surface.width : surface.x;
  const room = Math.max(CELL, (end - front) * direction);
  return clamp((BOW_FILL * load) / room, height, TALLEST_PILE_UP * height);
}

/**
 * Removes the snow above the lower half of the disc, on the ground to no more than a bite below what was there.
 * `fresh` is the part of it that was lying there before the stroke came, and `deepest` the most of that in a column.
 */
function cutDisc(
  surface: Surface,
  x: number,
  y: number,
  radius: number,
  { before, uncut }: Stroke,
): { moved: number; fresh: number; deepest: number } {
  const field = surface.field!;
  const first = Math.max(0, Math.floor((x - radius - surface.x - field.start) / CELL));
  const last = Math.min(field.columns - 1, Math.floor((x + radius - surface.x - field.start) / CELL));
  let moved = 0;
  let fresh = 0;
  let deepest = 0;
  for (let column = first; column <= last; column++) {
    const across = columnX(surface, column) - x;
    if (Math.abs(across) >= radius) continue;
    const half = Math.sqrt(radius * radius - across * across);
    const base = surface.y + field.base[column]!;
    // A pointer wholly inside the element is not touching the snow on top of it.
    if (y - half >= base) continue;
    const floor = surface.kind === 'ground' ? base - before[column]! + DEEPEST_BITE : Infinity;
    const lay = heightOf(field, column);
    const firm = field.firm[column]!;
    const taken = takeAbove(surface, column, Math.min(y + half, floor));
    if (taken <= 0) continue;
    // The pointer stirs snow, it does not press it: called firm, a heap it cut would stand as a cliff ever after.
    field.firm[column] = Math.min(firm, field.depth[column]!);
    moved += taken;
    fresh += Math.max(0, Math.min(lay, uncut[column]!) - heightOf(field, column)) * CELL;
    deepest = Math.max(deepest, Math.min(lay, uncut[column]!));
    uncut[column] = Math.min(uncut[column]!, heightOf(field, column));
  }
  return { moved, fresh, deepest };
}
