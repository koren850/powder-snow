/** The pointer sweeping snow aside (architecture, section 5). */
import { clamp } from '../math';
import { CELL, type Spill, type Surface } from '../model';
import { addSnow, columnAt, columnX, takeAbove, topAt } from './field';

const SPRAY_SHARE = 0.15; // of the cut snow that flies when the spray setting is 1
const MIN_CRUMB = 1; // px²; less than this is not worth throwing
const SPRAY_SPEED = 60; // px/s forwards, so crumbs come down on the heap ahead
const DEEPEST_BITE = 48; // px below the snow ahead: in deep ground snow the pointer ploughs a furrow, not a canyon
const HEAP_BREADTH = 2; // px of reach per px of snow ahead: turns 24 px of snow into the measured 39 px heap
const TALL_HEAP = 30; // px of snow ahead from which a heap spreads much faster than it rises
const TALL_BREADTH = 10; // px of further reach per px above that
const WIDEST_HEAP = 250; // px; deep ground snow must not be thrown half way across the page

/**
 * Cuts a disc's lower edge through the snow, at one position along the pointer's path. `direction` is the way the
 * pointer moves and `spray` the setting. Returns the area moved.
 */
export function plough(
  surface: Surface,
  x: number,
  y: number,
  radius: number,
  direction: -1 | 1,
  spray: number,
  spill: Spill,
): number {
  const moved = cutDisc(surface, x, y, radius, biteFloor(surface, x + direction * (radius + CELL)));
  if (moved <= 0) return 0;

  let sprayed = moved * clamp(SPRAY_SHARE * spray, 0, 1);
  if (sprayed < MIN_CRUMB) sprayed = 0;
  const front = x + direction * radius;
  if (sprayed > 0) {
    const top = Math.min(y, topAt(surface, front));
    spill(front, top - CELL, sprayed, direction * SPRAY_SPEED);
  }

  // A heap that has grown is laid down wider, so it stays a mound and never a spike.
  const beyond = columnAt(surface, front + direction * radius);
  const aheadDepth = beyond < 0 ? 0 : surface.field!.depth[beyond]!;
  const breadth = HEAP_BREADTH * aheadDepth + TALL_BREADTH * Math.max(0, aheadDepth - TALL_HEAP);
  // At least as wide as addSnow will lay this much anyway.
  const spread = Math.max(clamp(breadth, radius, WIDEST_HEAP), Math.sqrt(2 * moved));
  // All of the heap lies ahead of the disc, so the track behind stays bare.
  const reach = spread + CELL;
  const heapX = front + direction * reach;
  const rest = moved - sprayed;
  const falls = surface.kind === 'ground' ? 0 : rest * shareBeyond(surface, heapX, reach, direction);
  const refused = addSnow(surface, clamp(heapX, surface.x, surface.x + surface.width), rest - falls, spread);
  const over = falls + refused;
  const end = direction > 0 ? surface.x + surface.width : surface.x;
  if (over > 0) spill(clamp(heapX, Math.min(front, end), Math.max(front, end)), y, over, direction * SPRAY_SPEED);
  return moved;
}

/**
 * The lowest world height one pass may cut to. Only the ground has a limit: on an element the snow ahead is soon the
 * plough's own heap, and a floor that rose with it would leave the track like a washboard.
 */
function biteFloor(surface: Surface, aheadX: number): number {
  const top = surface.kind === 'ground' ? topAt(surface, aheadX) : Infinity;
  return top === Infinity ? Infinity : top + DEEPEST_BITE;
}

/** The share of a round heap, `reach` each side of `x`, that would lie past the end of the element. */
function shareBeyond(surface: Surface, x: number, reach: number, direction: -1 | 1): number {
  const end = direction > 0 ? surface.x + surface.width : surface.x;
  const room = clamp(((end - x) * direction) / reach, -1, 1);
  return (1 - room) / 2 - Math.sin(Math.PI * room) / (2 * Math.PI);
}

/** Removes the snow above the lower half of the disc, down to `floor` at most. Returns the area removed. */
function cutDisc(surface: Surface, x: number, y: number, radius: number, floor: number): number {
  const field = surface.field;
  if (!field) return 0;
  const first = Math.max(0, Math.floor((x - radius - surface.x - field.start) / CELL));
  const last = Math.min(field.columns - 1, Math.floor((x + radius - surface.x - field.start) / CELL));
  let removed = 0;
  for (let column = first; column <= last; column++) {
    const across = columnX(surface, column) - x;
    if (Math.abs(across) >= radius) continue;
    const half = Math.sqrt(radius * radius - across * across);
    // A pointer wholly inside the element is not touching the snow on top of it.
    if (y - half >= surface.y + field.base[column]!) continue;
    removed += takeAbove(surface, column, Math.min(y + half, floor));
  }
  return removed;
}
