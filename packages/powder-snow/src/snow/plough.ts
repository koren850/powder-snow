/** The pointer sweeping snow aside (architecture, section 5). */
import { heightOf } from '../geometry';
import { clamp, noise } from '../math';
import { CELL, GRAVITY, type Spill, type Surface } from '../model';
import { columnAt, columnTop, columnX, cutAbove, heightsOf, LIP, topAt } from './field';
import { bankArea, pourBank, roomAhead, shearFace, type Pour } from './heap';
import { REPOSE } from './repose';

// The share of the cut snow that flies, at spray 1. What decides it is v² / (g d): the energy of the moving snow
// against that of lifting it over its own depth d. Below 1 snow only rides up and falls back; far above, much of it
// is cast. The most and the halfway point are choices: no measurement of snow was found.
const MOST_THROWN = 0.3;
const HALF_THROWN = 7; // v² / (g d) at which half of the most flies: 500 px/s in 24 px of snow
const MIN_CRUMB = 1; // px²; less than this is not worth throwing
// Crumbs fly forwards faster than the tool, or they would land in the track it has just cleared: so many times its
// speed, which is counted from SPRAY_SPEED to FASTEST_SPRAY px/s, as a flick must not shoot snow across the page.
const SPRAY_LEAD = 1.5;
const SPRAY_SPEED = 60;
const FASTEST_SPRAY = 400;
// What lies above the tool goes with it, up to this many radii; of deeper cover ever less, as it closes over the tool
// again. Chosen: it clears 60 px of snow off an element, and leaves a furrow in deep ground snow, not a canyon.
const CARRIED_COVER = 5;
const TOUCH = 0.25; // radii of cover that give way at the first touch; the rest only as the tool gets moving
// How far ahead the bank reaches when it holds all that the tool can carry, px: so many radii, and more in deeper snow.
// The first keeps a track of 280 px through 24 px of snow bare; more than that runs back over the tool.
const REACH_PER_RADIUS = 15;
const REACH_PER_DEPTH = 1.3;
// Snow never slides over evenly: what the tool carries wavers by this share, over about so many px, and with it how much
// is left lying in the track.
const UNEVEN = 0.03;
const UNEVEN_OVER = 30;
const UNEVEN_SEED = 1; // any number
const AVALANCHE = 1.02; // times that reach at which the surplus goes over, down to the reach itself: in small slides
const CREST_REACH = 6; // radii ahead of the tool within which its bank has its top
// Against the side of the page the bank has nowhere to go, so it piles up into a heap that leans there, as steep as
// loose snow lies nearly to its top.
const HEAPED_CROWN = 1.4;
// And the tool goes into that heap instead of through it: the less way the snow has left, the less of it gives way. This
// power of the way left is taken per 3 px, so that most of the heap stays from about half a bank's length on.
const GIVES_WAY = 3;
const GATHERED = 0.5; // of its length that a tool has to go for the bank to count
const OVER_FLYING = 0.6; // of the share that flies of fresh snow: what runs over the tool only tumbles
const LEFT_BEHIND = 0.5; // of the tool's speed, that crumbs falling behind it have at most
// How flat the bank is. It rolls over early, because snow sheds off the top: this gives the measured heap.
const CROWN = 4.7;
// Rise per px of the bank against the tool: steeper than loose snow lies, as the push holds it up.
const AGAINST_BLADE = 2;
const BEHIND_BLADE = 0.7; // the same for what comes to lie behind it: a slide that has run out
const TURNED = 2; // radii back from its furthest point that make a new stroke; less is a trembling hand
// The bank of a held ball stands BANK_LIP + BANK_GROWTH * sqrt(its area) above the snow it is pushed into, at most.
const BANK_LIP = 4;
const BANK_GROWTH = 0.24;
const LONGEST_JUMP = 4; // radii between two cuts of one stroke

/** One run of the pointer in one direction, over one field. */
interface Stroke {
  direction: -1 | 1;
  x: number;
  furthest: number; // x, that way
  startX: number;
  startY: number;
  travelled: number; // px from the start, at its furthest: trembling adds nothing to it
  deepest: number; // px of snow the tool has met at most
  bank?: number; // px that its bank reaches
  before: Float64Array; // the heights as the stroke found them
  uncut: Float64Array; // and how much of that the pointer has not yet cut
}

/** The disc at one position along its path, and what decides how its snow lies and flies. */
interface Tool {
  x: number;
  y: number;
  radius: number;
  speed: number | undefined; // px/s
  steepness: number;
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
  motion: Motion = {},
): number {
  const { speed, steepness = 1 } = motion;
  if (!surface.field) return 0;
  const lastX = strokes.get(surface.field)?.x ?? x;
  const stroke = strokeAt(surface, x, y, radius, direction);
  const tool: Tool = { x, y, radius, speed, steepness };
  const highest = reachableHeights(surface, stroke, tool, Math.abs(x - lastX));
  const { moved, fresh, deepest } = cutDisc(surface, tool, stroke, direction);
  if (moved <= 0) return 0;

  // Only snow met for the first time flies: the bank is cut again with every step, and would be thrown over and over.
  const flying = clamp(thrownShare(speed, deepest) * spray, 0, 1);
  const sprayed = fresh * flying < MIN_CRUMB ? 0 : fresh * flying;
  const sides: readonly (-1 | 1)[] = direction === 0 ? [-1, 1] : [direction];
  for (const side of sides) {
    const over = push(surface, stroke, tool, side, (moved - sprayed) / sides.length, spill, highest);
    if (over > 0) runOver(surface, stroke, tool, side, over, OVER_FLYING * flying, spill);
    if (sprayed > 0) {
      const crest = crestAhead(surface, x + side * radius, radius, side);
      const away = side * SPRAY_LEAD * clamp(speed ?? 0, SPRAY_SPEED, FASTEST_SPRAY);
      spill(crest, Math.min(y, topAt(surface, crest)) - CELL, sprayed / sides.length, away);
    }
  }
  return moved;
}

/** World x of the top of the bank's face, where thrown snow leaves it: from any lower it would fly into the bank. */
function crestAhead(surface: Surface, front: number, radius: number, direction: -1 | 1): number {
  let crest = front + direction * CELL;
  // No further than its bank can have its top: where that runs into rising ground, the snow would leave from a hill that
  // the tool has not reached.
  for (let way = CELL; way < CREST_REACH * radius; way += CELL) {
    if (topAt(surface, crest + direction * CELL) >= topAt(surface, crest)) break;
    crest += direction * CELL;
  }
  return crest;
}

/** Forgets the stroke, so that the next cut takes the snow as it finds it. */
export function endStroke(surface: Surface): void {
  if (surface.field) strokes.delete(surface.field);
}

function strokeAt(surface: Surface, x: number, y: number, radius: number, direction: -1 | 0 | 1): Stroke {
  const field = surface.field!;
  let stroke = strokes.get(field);
  if (
    !stroke ||
    stroke.before.length !== field.columns ||
    Math.abs(x - stroke.x) > LONGEST_JUMP * radius ||
    (direction === -stroke.direction && (stroke.furthest - x) * stroke.direction > TURNED * radius)
  ) {
    const travelled = stroke && Math.abs(x - stroke.x) <= LONGEST_JUMP * radius ? stroke.travelled : 0;
    stroke = {
      direction: direction || 1,
      x,
      furthest: x,
      startX: x,
      startY: y,
      travelled,
      deepest: 0,
      before: heightsOf(field),
      uncut: heightsOf(field),
    };
    strokes.set(field, stroke);
  }
  stroke.x = x;
  if ((x - stroke.furthest) * stroke.direction > 0) stroke.furthest = x;
  stroke.travelled = Math.max(stroke.travelled, Math.hypot(x - stroke.startX, y - stroke.startY));
  return stroke;
}

/** How much of `depth` px of snow above its lower edge a tool takes with it. */
function takenOf(depth: number, radius: number, travelled: number): number {
  const cover = depth - 2 * radius;
  if (cover <= 0) return depth;
  const carried = CARRIED_COVER * radius;
  const wedge = cover <= carried ? cover : Math.sqrt(carried * cover) * (carried / cover);
  return (2 * radius + wedge) * Math.min(1, (TOUCH * radius + 2 * travelled) / cover);
}

function thrownShare(speed: number | undefined, depth: number): number {
  if (speed === undefined) return MOST_THROWN / 2;
  const energy = speed ** 2 / (GRAVITY * Math.max(depth, CELL));
  return (MOST_THROWN * energy) / (energy + HALF_THROWN);
}

/**
 * Lays what was cut in front of the disc, as far as the tool can carry it, and lets what lies past the end of an
 * element fall. Returns the snow that is too much for the tool.
 */
function push(
  surface: Surface,
  stroke: Stroke,
  tool: Tool,
  direction: -1 | 1,
  area: number,
  spill: Spill,
  highest?: Float64Array,
): number {
  if (area <= 0) return 0;
  const { x, y, radius, speed, steepness } = tool;
  const { uncut } = stroke;
  const jam = jammed(surface, stroke, tool, direction);
  const pour: Pour = {
    from: x + direction * radius,
    direction,
    area,
    floor: floorUnder(surface, x),
    before: uncut,
    dense: true,
    height: Infinity,
    crown: CROWN + (HEAPED_CROWN - CROWN) * jam,
    lean: AGAINST_BLADE * (1 - jam) + REPOSE * jam,
    steepness,
    highest,
    length: stroke.bank,
  };
  pour.area += shearFace(surface, pour, givesWay(jam));
  const wanted = pour.area;
  const wavering = 1 + UNEVEN * noise(UNEVEN_SEED, x / UNEVEN_OVER);
  const reach = wavering * reachOf(stroke, tool);
  if (wanted > roomAhead(surface, pour, AVALANCHE * reach, wanted))
    pour.area = Math.min(wanted, roomAhead(surface, pour, reach));
  const left = pourBank(surface, pour);
  stroke.bank = pour.length;
  // Against the side of the page there is no end to fall from.
  if (surface.kind === 'ground') return wanted - pour.area + left;
  if (left > 0) spillOverEnd(surface, direction, y, left, spill, speed);
  return wanted - pour.area;
}

/**
 * How high every column can stand once the tool has come `way` px further into a bank that leans on the side of the page:
 * snow there rises no faster than the front of a moving bank lifts it. In the open the bank's own shape sees to that.
 */
function reachableHeights(surface: Surface, stroke: Stroke, tool: Tool, way: number): Float64Array | undefined {
  if (jammed(surface, stroke, tool, stroke.direction) === 0) return undefined;
  const rise = REPOSE * tool.steepness * way;
  return heightsOf(surface.field!).map((height) => height + rise);
}

/** How far ahead of the tool the bank reaches when it holds all that this can carry, px. */
function reachOf({ deepest }: Stroke, { radius, steepness }: Tool): number {
  return (REACH_PER_RADIUS * radius + REACH_PER_DEPTH * deepest) / Math.sqrt(steepness);
}

/**
 * The share of a full bank that would lie past the side of the page, where no snow can go: 1 with the tool against it.
 * A stroke that has just begun has no bank yet, and room for what it cuts.
 */
function jammed(surface: Surface, stroke: Stroke, tool: Tool, direction: -1 | 1): number {
  if (surface.kind !== 'ground') return 0;
  const side = direction > 0 ? surface.x + surface.width : surface.x;
  const way = Math.max(0, (side - tool.x) * direction - tool.radius);
  const bank = reachOf(stroke, tool);
  return clamp(1 - way / bank, 0, 1) * Math.min(1, Math.abs(tool.x - stroke.startX) / (GATHERED * bank));
}

/** The share of the snow in the tool's way that gives way to it. */
function givesWay(jam: number): number {
  return (1 - jam) ** GIVES_WAY;
}

/**
 * What the tool cannot carry runs back over it and lies down behind it in the track, the faster it goes the more of it
 * as crumbs.
 */
function runOver(
  surface: Surface,
  { uncut }: Stroke,
  { x, radius, speed = SPRAY_SPEED, steepness }: Tool,
  direction: -1 | 1,
  area: number,
  flying: number,
  spill: Spill,
): void {
  const crumbs = area * flying;
  const back = direction > 0 ? -1 : 1;
  const left = pourBank(surface, {
    from: x + back * radius,
    direction: back,
    area: area - crumbs,
    floor: floorUnder(surface, x),
    before: uncut,
    dense: true,
    height: Infinity,
    crown: CROWN,
    lean: BEHIND_BLADE,
    steepness,
  });
  if (crumbs + left <= 0) return;
  // Off the crest it came over, and slower than the tool, so that it comes down behind that.
  const crest = crestAhead(surface, x + direction * radius, radius, direction);
  spill(crest, Math.min(surface.y, topAt(surface, crest)) - CELL, crumbs + left, direction * speed * LEFT_BEHIND);
}

function floorUnder(surface: Surface, x: number): number {
  const field = surface.field!;
  return heightOf(field, columnAt(surface, clamp(x, columnX(surface, 0), columnX(surface, field.columns - 1))));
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

/**
 * How far above the snow it is pushed into the bank before a held ball stands at most, px: the more it holds, the
 * higher, but only as its square root, and most of the new snow goes into its length.
 */
export function bankHeight(
  surface: Surface,
  before: Float64Array,
  front: number,
  direction: -1 | 1,
  area: number,
  steepness: number,
): number {
  const load = area + bankArea(surface, before, front, direction);
  return (BANK_LIP + BANK_GROWTH * Math.sqrt(load)) * Math.sqrt(steepness);
}

/**
 * Removes the snow above the lower half of the disc, as far as the tool takes that along.
 * `fresh` is the part of it that was lying there before the stroke came, and `deepest` the most of that in a column.
 */
function cutDisc(
  surface: Surface,
  tool: Tool,
  stroke: Stroke,
  direction: -1 | 0 | 1,
): { moved: number; fresh: number; deepest: number } {
  const { x, y, radius } = tool;
  const { before, uncut, travelled } = stroke;
  const gives = direction === 0 ? 1 : givesWay(jammed(surface, stroke, tool, direction));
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
    const above = before[column]! - Math.max(0, base - y - half); // px of snow that lay above the edge
    const floor = base - before[column]! + takenOf(above, radius, travelled);
    const top = columnTop(surface, column);
    moved += cutAbove(surface, column, top + gives * (Math.min(y + half, floor) - top));
    // Read off what lay there and not off what stands there now: some of it has already come down off the face.
    const left = Math.min(uncut[column]!, heightOf(field, column));
    if (left < uncut[column]!) deepest = Math.max(deepest, uncut[column]!);
    fresh += (uncut[column]! - left) * CELL;
    uncut[column] = left;
  }
  stroke.deepest = Math.max(stroke.deepest, deepest);
  return { moved, fresh: Math.min(fresh, moved), deepest };
}
