/** What changes for the pointer near the side of the page, where its bank has nowhere to go (architecture, section 5). */
import { clamp } from '../math';
import type { Surface } from '../model';
import { ownHeights } from './field';
import { REPOSE } from './repose';
import { reachOf, type Stroke, type Tool } from './stroke';

// The tool goes into the heap that leans there instead of through it: the less way the snow has left, the less of it
// gives way. This power of the way left is taken per 3 px, so that most of the heap stays from about half a bank's
// length on.
const GIVES_WAY = 3;
const GATHERED = 0.5; // of its length that a tool has to go for the bank to count

/**
 * The share of a full bank that would lie past the side of the page, where no snow can go: 1 with the tool against it.
 * A stroke that has just begun has no bank yet, and room for what it cuts.
 */
export function jammed(surface: Surface, stroke: Stroke, tool: Tool, direction: -1 | 1): number {
  if (surface.kind !== 'ground') return 0;
  const side = direction > 0 ? surface.x + surface.width : surface.x;
  const way = Math.max(0, (side - tool.x) * direction - tool.radius);
  const bank = reachOf(stroke, tool);
  return clamp(1 - way / bank, 0, 1) * Math.min(1, Math.abs(tool.x - stroke.startX) / (GATHERED * bank));
}

/** The share of the snow in the tool's way that gives way to it. */
export function givesWay(jam: number): number {
  return (1 - jam) ** GIVES_WAY;
}

/**
 * How high every column can stand once the tool has gone on into a bank that leans on the side of the page:
 * snow there rises no faster than the front of a moving bank lifts it. In the open the bank's own shape sees to that.
 */
export function reachableHeights(surface: Surface, stroke: Stroke, tool: Tool): Float64Array | undefined {
  if (jammed(surface, stroke, tool, stroke.direction) === 0) return undefined;
  const rise = REPOSE * tool.steepness * stroke.way;
  return ownHeights(surface.field!).map((height) => height + rise);
}
