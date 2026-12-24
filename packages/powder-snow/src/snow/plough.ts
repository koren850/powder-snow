/** The pointer sweeping snow aside (architecture, section 5). */
import { heightOf } from '../geometry';
import { clamp, noise } from '../math';
import { CELL, GRAVITY, type Spill, type Surface } from '../model';
import { cutAbove } from './add-and-take';
import { columnAt, columnTop, columnX, firstColumn, lastColumn, topAt } from './field';
import { FASTEST_SPRAY, pourBank, roomAhead, shearFace, spillOverEnd, SPRAY_SPEED, type Pour } from './heap';
import { REPOSE } from './repose';
import { givesWay, jammed, reachableHeights } from './side-of-page';
import { reachOf, strokeAt, type Stroke, type Tool } from './stroke';

// The share of the cut snow that flies, at spray 1. What decides it is v² / (g d): the energy of the moving snow
// against that of lifting it over its own depth d. Below 1 snow only rides up and falls back; far above, much of it
// is cast. The most and the halfway point are choices: no measurement of snow was found.
const MOST_THROWN = 0.3;
const HALF_THROWN = 7; // v² / (g d) at which half of the most flies: 500 px/s in 24 px of snow
const MIN_CRUMB = 1; // px²; less than this is not worth throwing
// Of the tool's speed, that crumbs fly forwards at: any slower, and they would land in the track it has just cleared.
const SPRAY_LEAD = 1.5;
// What lies above the tool goes with it, up to this many radii; of deeper cover ever less, as it closes over the tool
// again. Chosen: it clears 60 px of snow off an element, and leaves a furrow in deep ground snow, not a canyon.
const CARRIED_COVER = 5;
const TOUCH = 0.25; // radii of cover that give way at the first touch; the rest only as the tool gets moving
// Snow never slides over evenly: what the tool carries wavers by this share, over about so many px, and with it how much
// is left lying in the track.
const UNEVEN = 0.03;
const UNEVEN_OVER = 30;
const UNEVEN_SEED = 1; // any number
const AVALANCHE = 1.02; // times its full reach at which the surplus goes over, down to the reach itself: in small slides
const CREST_REACH = 6; // radii ahead of the tool within which its bank has its top
const OVER_FLYING = 0.6; // of the share that flies of fresh snow: what runs over the tool only tumbles
const LEFT_BEHIND = 0.5; // of the tool's speed, that crumbs falling behind it have at most
// How flat the bank is. It rolls over early, because snow sheds off the top: this gives the measured heap.
const CROWN = 4.7;
// Against the side of the page the bank has nowhere to go, so it piles up into a heap that leans there, as steep as
// loose snow lies nearly to its top.
const HEAPED_CROWN = 1.4;
// Rise per px of the bank against the tool: steeper than loose snow lies, as the push holds it up.
const AGAINST_BLADE = 2;
const BEHIND_BLADE = 0.7; // the same for what comes to lie behind it: a slide that has run out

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
  const stroke = strokeAt(surface, x, y, radius, direction);
  const tool: Tool = { x, y, radius, speed, steepness };
  const highest = reachableHeights(surface, stroke, tool);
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

/** How much of `depth` px of snow above its lower edge a tool takes with it. */
function takenOf(depth: number, radius: number, travelled: number): number {
  const cover = depth - 2 * radius;
  if (cover <= 0) return depth;
  const carried = CARRIED_COVER * radius;
  const wedge = cover <= carried ? cover : Math.sqrt(carried * cover) * (carried / cover);
  return (2 * radius + wedge) * Math.min(1, (TOUCH * radius + 2 * travelled) / cover);
}

/** The share of the fresh snow that flies, at `spray` 1, from snow `depth` px deep. */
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
  pour.area = carriedOf(surface, pour, stroke, tool);
  const left = pourBank(surface, pour);
  stroke.bank = pour.length;
  // Against the side of the page there is no end to fall from.
  if (surface.kind === 'ground') return wanted - pour.area + left;
  if (left > 0) spillOverEnd(surface, direction, y, left, spill, speed);
  return wanted - pour.area;
}

/** How much of the snow that the tool has to push it can. Once the bank is full, more goes over than has just come. */
function carriedOf(surface: Surface, pour: Pour, stroke: Stroke, tool: Tool): number {
  const reach = (1 + UNEVEN * noise(UNEVEN_SEED, tool.x / UNEVEN_OVER)) * reachOf(stroke, tool);
  if (pour.area <= roomAhead(surface, pour, AVALANCHE * reach, pour.area)) return pour.area;
  return Math.min(pour.area, roomAhead(surface, pour, reach));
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

/** How high the snow stands that is left under the tool. */
function floorUnder(surface: Surface, x: number): number {
  const field = surface.field!;
  return heightOf(field, columnAt(surface, clamp(x, columnX(surface, 0), columnX(surface, field.columns - 1))));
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
  const first = firstColumn(surface, x - radius);
  const last = lastColumn(surface, x + radius);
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
