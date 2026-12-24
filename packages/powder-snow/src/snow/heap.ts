/**
 * The bank of snow in front of whatever is pushing it (architecture, section 5). It is a bow wave: a front that slopes
 * as loose snow does, rolling over into a crown at the pushing face. The more it holds the further its toe reaches and
 * the higher it stands, always in the same proportions. Snow that a tool has broken up packs denser than it lay.
 */
import { heightOf } from '../geometry';
import { clamp } from '../math';
import { CELL, SHAKEN, type SnowField, type Spill, type Surface } from '../model';
import { cutAbove } from './add-and-take';
import { columnAt, columnX, LIP, markChanged } from './field';
import { REPOSE } from './repose';

const SEARCH = 14; // attempts at most to find how long the bank must be
const FIRST_GUESS = 4; // times the square root of its area
const ENOUGH = 1.03; // times the area that finds room: near enough, as the area is made exact afterwards
const CLOSE_ENOUGH = 0.02; // of the toe's distance
const PAST_THE_END = 64; // px beyond twice the way to the end that a bank is worked out, which bounds the search

/** Px/s that thrown snow counts the speed of what throws it from, and up to: a flick must not shoot it across the page. */
export const SPRAY_SPEED = 60;
export const FASTEST_SPRAY = 400;

export interface Pour {
  from: number; // world x of the pushing face
  direction: -1 | 1;
  area: number; // px² to lay down
  dense: boolean; // broken up by a tool, and so packed closer than it lay
  floor: number; // height left at the foot of the face
  before: Float64Array; // heights of the snow it is pushed into
  height: number; // px that the crest stands above that snow at most
  crown: number; // how flat it is: the crest stands REPOSE / crown of its length high, and no higher than `height`
  lean: number; // rise per px of the side against the face
  steepness: number; // the setting
  highest?: Float64Array; // height to which each column can have risen by now
  length?: number; // px that the bank reaches, near enough to begin the search with; pourBank leaves what it found
}

/**
 * Lays the bank. Returns the area that found no room: what would have lain past the end of an element, or under a
 * ball with nowhere else to go.
 */
export function pourBank(surface: Surface, pour: Pour): number {
  const field = surface.field!;
  const { direction } = pour;
  const area = pour.area * roomOf(field, pour);
  const first = firstColumn(surface, pour);

  const end = surface.x + field.start + (direction > 0 ? field.columns * CELL : 0);
  const longest = 2 * Math.max(0, (end - pour.from) * direction) + PAST_THE_END;
  const length = lengthFor(surface, pour, first, area, longest);
  pour.length = length;
  const room = roomUnder(surface, pour, first, length, Infinity);
  if (room <= 0) return pour.area;
  const inside = fill(surface, pour, first, length, Math.min(1, area / room));
  if (inside > 0) markChanged(field);
  const left = pour.area - inside;
  return left > 1e-9 ? left : 0;
}

/**
 * Takes what stands steeper over the pushing face than the bank can lean on it: it comes down on the tool, to be pushed
 * on. `share` is how much of that does. Returns the area taken.
 */
export function shearFace(surface: Surface, pour: Pour, share: number): number {
  const field = surface.field!;
  let taken = 0;
  for (let column = firstColumn(surface, pour); column >= 0 && column < field.columns; column += pour.direction) {
    const face = faceAt(surface, pour, column);
    const height = heightOf(field, column);
    if (height <= face) break;
    taken += cutAbove(surface, column, surface.y + field.base[column]! - height + share * (height - face));
  }
  return taken;
}

/** Height of the side against the pushing face, over a column. */
function faceAt(surface: Surface, pour: Pour, column: number): number {
  return pour.floor + pour.lean * (along(surface, pour, column) + CELL / 2);
}

/** How long, px, the bank must be to hold `area` px² more, or `longest` if none can. */
function lengthFor(surface: Surface, pour: Pour, first: number, area: number, longest: number): number {
  let short = 0;
  let long = longest;
  let length = Math.min(longest, pour.length ?? FIRST_GUESS * Math.sqrt(area));
  for (let attempt = 0; attempt < SEARCH; attempt++) {
    const room = roomUnder(surface, pour, first, length, ENOUGH * area);
    if (room < area) short = length;
    else long = length;
    if (room >= area && room < ENOUGH * area) break;
    if (long - short <= CLOSE_ENOUGH * long) return long;
    // The room grows about as the square of the length; whatever that misses, halving finds.
    const next = length * clamp(Math.sqrt(area / Math.max(room, 1e-9)), 0.5, 2);
    length = next > short && next < long && attempt % 3 < 2 ? next : (short + long) / 2;
  }
  return long;
}

/** How much snow, px², a bank `length` px long would still take, counted until there is `enough`. */
export function roomAhead(surface: Surface, pour: Pour, length: number, enough = Infinity): number {
  const room = roomOf(surface.field!, pour);
  return roomUnder(surface, pour, firstColumn(surface, pour), length, enough * room) / room;
}

/** Px of height that every px of the bank's snow takes. */
function roomOf(field: SnowField, { dense }: Pour): number {
  return dense ? 1 - field.give : 1;
}

function firstColumn(surface: Surface, { from, direction }: Pour): number {
  const start = Math.ceil((from - surface.x - surface.field!.start) / CELL - 0.5);
  return direction > 0 ? start : start - 1;
}

/** The area between the snow and a bank `length` px long, counted until there is `enough`. */
function roomUnder(surface: Surface, pour: Pour, first: number, length: number, enough: number): number {
  let room = 0;
  for (let column = first; room < enough && covers(surface, pour, column, length); column += pour.direction) {
    room += gapUnder(surface, pour, column, length) * CELL;
  }
  return room;
}

/** Fills that `share` of the room under the bank, and returns the snow that was laid inside the field. */
function fill(surface: Surface, pour: Pour, first: number, length: number, share: number): number {
  const { depth, packed, flow, columns } = surface.field!;
  const room = roomOf(surface.field!, pour);
  let laid = 0;
  for (let column = first; covers(surface, pour, column, length); column += pour.direction) {
    const rise = gapUnder(surface, pour, column, length) * share;
    // What would lie past the end of an element is left for the caller to drop.
    if (rise <= 0 || column < 0 || column >= columns) continue;
    const amount = rise / room;
    depth[column]! += amount;
    if (pour.dense) packed[column]! += amount;
    laid += amount * CELL;
    if (column < columns - 1 && flow[column] === 0) flow[column] = SHAKEN;
    if (column > 0 && flow[column - 1] === 0) flow[column - 1] = SHAKEN;
  }
  return laid;
}

/** Px from the pushing face to the middle of a column. */
function along(surface: Surface, { from, direction }: Pour, column: number): number {
  return Math.max(0, (surface.x + surface.field!.start + (column + 0.5) * CELL - from) * direction);
}

/** Whether a bank of this length reaches the column. Past the end of an element it does; past a wall it does not. */
function covers(surface: Surface, pour: Pour, column: number, length: number): boolean {
  const inside = column >= 0 && column < surface.field!.columns;
  return along(surface, pour, column) < length && (inside || surface.kind !== 'ground');
}

/** Px of room between the snow of a column and the bank above it. */
function gapUnder(surface: Surface, pour: Pour, column: number, length: number): number {
  const field = surface.field!;
  const { ceiling, columns } = field;
  const { before, height, crown, steepness } = pour;
  const distance = along(surface, pour, column);
  const front = REPOSE * steepness; // at the toe, where the bank is steepest
  const crest = Math.min(height, (front * length) / crown);
  // Rises from the toe along the front and bends ever more gently, to be level at three times the crest's height.
  const below = 1 - Math.min(1, (front * (length - distance)) / crest / 3);
  const bow = crest * (1 - below * below * below);
  // Past the end of an element the bank goes on in the air, where nothing it lays ever stays.
  if (column < 0 || column >= columns) return bow;
  const highest = pour.highest?.[column] ?? Infinity;
  const top = Math.min(before[column]! + bow, faceAt(surface, pour, column), ceiling[column]!, highest);
  return Math.max(0, top - heightOf(field, column));
}

/** The area standing above `before` in the bank that begins at world x `from`. */
export function bankArea(surface: Surface, before: Float64Array, from: number, direction: -1 | 1): number {
  const field = surface.field!;
  const { columns } = field;
  const column = columnAt(surface, from);
  if (column < 0) return 0;
  let area = 0;
  let gap = 0;
  for (let at = column; at >= 0 && at < columns && gap < 4; at += direction) {
    if ((columnX(surface, at) - from) * direction < 0) continue;
    const above = heightOf(field, at) - before[at]!;
    if (above > 0.5) {
      area += above * CELL;
      gap = 0;
    } else gap++;
  }
  return area;
}

/** What the bank would have held past the end of an element falls from there, no faster than it was pushed. */
export function spillOverEnd(
  surface: Surface,
  direction: -1 | 1,
  y: number,
  area: number,
  spill: Spill,
  speed = SPRAY_SPEED,
): void {
  const end = direction > 0 ? surface.x + surface.width + LIP : surface.x - LIP;
  spill(end + direction * CELL, Math.min(y, surface.y), area, direction * Math.min(speed, FASTEST_SPRAY), true);
}
