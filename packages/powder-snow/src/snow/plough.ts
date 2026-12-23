/** The pointer sweeping snow aside (architecture, section 5). */
import { clamp } from '../math';
import { CELL, type Spill, type Surface } from '../model';
import { addSnow, columnAt, columnX, takeAbove, topAt } from './field';

const SPRAY_SHARE = 0.15; // of the cut snow that flies when the spray setting is 1
const MIN_CRUMB = 1; // px²; less than this is not worth throwing
const SPRAY_SPEED = 60; // px/s forwards, so crumbs come down on the heap ahead
const HEAP_BREADTH = 2; // px of reach per px of snow ahead; turns 24 px of snow into the measured 39 px heap
const WIDEST_HEAP = 160; // px; deep ground snow must not be thrown half way across the page
const HEAP_AHEAD = 0.75; // the heap's middle sits this share of its reach in front of the disc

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
  const moved = cutDisc(surface, x, y, radius);
  if (moved <= 0) return 0;

  let sprayed = moved * clamp(SPRAY_SHARE * spray, 0, 1);
  if (sprayed < MIN_CRUMB) sprayed = 0;
  const front = x + direction * radius;
  if (sprayed > 0) {
    const top = Math.min(y, topAt(surface, front));
    spill(front, top - CELL, sprayed, direction * SPRAY_SPEED);
  }

  // A heap that has grown is laid down wider, so it stays a mound and never a spike.
  const ahead = columnAt(surface, front + direction * radius);
  const aheadDepth = ahead < 0 ? 0 : surface.field!.depth[ahead]!;
  const spread = Math.max(radius, Math.min(WIDEST_HEAP, HEAP_BREADTH * aheadDepth));
  const heapX = front + direction * spread * HEAP_AHEAD;
  const overTheEdge = addSnow(surface, heapX, moved - sprayed, spread);
  if (overTheEdge > 0) spill(heapX, y, overTheEdge, direction * SPRAY_SPEED);
  return moved;
}

/** Removes the snow above the lower half of the disc. Returns the area removed. */
function cutDisc(surface: Surface, x: number, y: number, radius: number): number {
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
    removed += takeAbove(surface, column, y + half);
  }
  return removed;
}
