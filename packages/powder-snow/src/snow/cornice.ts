/**
 * Set snow that gives way goes as a block, not as a trickle of grains: a lump off a face too tall to stand, and the
 * whole overloaded lip off the end of an element (architecture, section 4.10).
 */
import { heightOf, radiusOfPiece } from '../geometry';
import { CELL, type SnowField, type Spill, type Surface } from '../model';
import { faceHeight, holdOf } from './cohesion';
import { columnTop, columnX, markChanged, trim } from './field';

const LARGEST_LUMP = 260; // px²: about 13 px across, the size of the largest lumps of a broken ball
const SHOULDER_ROUNDING = 12; // px of height over which the break runs into the snow that stays
const SMALLEST_BLOCK = 80; // px²; less than this is not seen as a lump and leaves as crumbs
const LIP_LEFT = 0.3; // of the holding height that stays at the very end when a lip breaks off
const SHOULDER_SLOPE = 1.2; // times as steep as loose snow lies: the break through set snow
const LIP_REACH = 0.75; // of the holding height: how far in from an end the lip that can break off goes
const NARROWEST_WITH_LIPS = 4; // times the lip's reach: the width under which an element has no lips to lose
const LIP_LOAD = 0.35; // of the holding height squared, px²: the load at which a lip breaks off, 560 at `cling` 1
const BLOCK_COLUMNS = 3; // columns of the crest that come down with a failing face
const BLOCK_SHARE = 0.35; // of the face's height taken off each of them
const TIP_SPEED = 30; // px/s outwards as a block topples

/** A face that has just given way drops the top of its crest as a lump. */
export function dropBlock(surface: Surface, high: number, low: number, friction: number, spill: Spill): void {
  const field = surface.field!;
  const outwards = low > high ? 1 : -1;
  const depth = BLOCK_SHARE * faceHeight(field, high, low, friction);
  let area = 0;
  for (let i = 0; i < BLOCK_COLUMNS; i++) {
    const column = high - outwards * i;
    if (column < 0 || column >= field.columns) break;
    // Less from each column further in, so that the bite is a slope and leaves no step.
    area += cut(field, column, heightOf(field, column) - depth * (1 - i / BLOCK_COLUMNS));
  }
  if (area <= 0) return;
  throwLumps(surface, spill, columnX(surface, low), columnTop(surface, high), area, outwards * TIP_SPEED);
}

/**
 * Breaks the lip off an end of an element once it stands taller than it can hold. Returns false if nothing did:
 * fresh snow holds nothing and is left to trickle off.
 */
export function breakLip(surface: Surface, end: number, outwards: -1 | 1, friction: number, spill: Spill): boolean {
  const field = surface.field!;
  const hold = holdOf(field, end);
  // The lip is what stands within reach of the end, the last column that far in being `top`.
  const reach = Math.round((LIP_REACH * hold) / CELL);
  // A narrow loaf rests on its whole width and keeps its shoulders.
  if (field.columns < NARROWEST_WITH_LIPS * reach) return false;
  const top = end - outwards * reach;

  // What stands proud of the shoulder that would be left is the load. It hangs on until it is heavy, or it would
  // dribble off as fast as it gathers.
  const lip = { surface, end, top, outwards, rise: SHOULDER_SLOPE * friction * CELL, foot: LIP_LEFT * hold };
  if (load(lip) < LIP_LOAD * hold * hold) return false;
  const area = breakOff(lip);
  throwLumps(
    surface,
    spill,
    columnX(surface, end) + outwards * CELL,
    columnTop(surface, end),
    area,
    outwards * TIP_SPEED,
  );
  markChanged(field);
  return true;
}

interface Lip {
  surface: Surface;
  end: number; // the outermost column
  top: number; // the column where the pile levels out
  outwards: -1 | 1;
  foot: number; // px that stay standing at the very end
  rise: number; // px per column that the shoulder left behind rises inwards
}

/** The area standing above the straight shoulder that a break would leave, from the end in to `top`. */
function load({ surface, end, top, outwards, foot, rise }: Lip): number {
  let area = 0;
  let line = foot;
  for (let column = end; column !== top - outwards; column -= outwards) {
    area += Math.max(0, heightOf(surface.field!, column) - line) * CELL;
    line += rise;
  }
  return area;
}

/**
 * Takes the lip off along that shoulder, and on inwards until it has run into the top of the pile with a curve: stopping
 * at `top` would leave a ledge with a sharp corner. Returns the area taken.
 */
function breakOff({ surface, end, outwards, foot, rise }: Lip): number {
  const field = surface.field!;
  let area = 0;
  let line = foot;
  for (let column = end; column >= 0 && column < field.columns; column -= outwards) {
    const height = heightOf(field, column);
    if (line >= height + SHOULDER_ROUNDING) break;
    // A smooth minimum of the pile and the shoulder.
    const near = Math.max(0, SHOULDER_ROUNDING - Math.abs(height - line));
    area += cut(field, column, Math.min(height, line) - (near * near) / (4 * SHOULDER_ROUNDING));
    line += rise;
  }
  return area;
}

/** Cuts a column down to `height`, leaving its pressed snow as it is. Returns the area taken. */
function cut(field: SnowField, column: number, height: number): number {
  const removed = Math.min(heightOf(field, column) - height, field.depth[column]! - field.firm[column]!);
  if (removed <= 0) return 0;
  field.depth[column]! -= removed;
  trim(field, column);
  return removed * CELL;
}

function throwLumps(surface: Surface, spill: Spill, x: number, y: number, area: number, vx: number): void {
  const lumps = Math.ceil(area / LARGEST_LUMP);
  if (area < SMALLEST_BLOCK) return spill(x, y, area, vx);
  // Of unequal size, as a break leaves them, each clear of the one above it along the face, and a little apart in
  // speed, so that they do not fall as one.
  const shares = (lumps * (lumps + 1)) / 2;
  let below = y;
  for (let lump = 0; lump < lumps; lump++) {
    const piece = (area * (lumps - lump)) / shares;
    const radius = radiusOfPiece(piece);
    spill(x + Math.sign(vx) * radius, below + radius, piece, vx / (lump + 1), surface);
    below += 2 * radius;
  }
}
