/** What the pointer remembers of its way through the snow, and how much it can push (architecture, section 5). */
import type { Surface } from '../model';
import { ownHeights } from './field';

const TURNED = 2; // radii back from its furthest point that make a new stroke; less is a trembling hand
const LONGEST_JUMP = 4; // radii between two cuts of one stroke
// How far ahead the bank reaches when it holds all that the tool can carry, px: so many radii, and more in deeper snow.
// The first keeps a track of 280 px through 24 px of snow bare; more than that runs back over the tool.
const REACH_PER_RADIUS = 15;
const REACH_PER_DEPTH = 1.3;

/** One run of the pointer in one direction, over one field. */
export interface Stroke {
  direction: -1 | 1;
  x: number;
  way: number; // px from the cut before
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
export interface Tool {
  x: number;
  y: number;
  radius: number;
  speed: number | undefined; // px/s
  steepness: number;
}

const strokes = new WeakMap<object, Stroke>();

/** Forgets the stroke, so that the next cut takes the snow as it finds it. */
export function endStroke(surface: Surface): void {
  if (surface.field) strokes.delete(surface.field);
}

/** The stroke that a cut at (x, y) belongs to: the one under way, or a new one. */
export function strokeAt(surface: Surface, x: number, y: number, radius: number, direction: -1 | 0 | 1): Stroke {
  const field = surface.field!;
  let stroke = strokes.get(field);
  const way = stroke ? Math.abs(x - stroke.x) : 0;
  const jumped = way > LONGEST_JUMP * radius;
  if (!stroke || stroke.before.length !== field.columns || jumped || hasTurned(stroke, x, radius, direction)) {
    stroke = {
      direction: direction || 1,
      x,
      way,
      furthest: x,
      startX: x,
      startY: y,
      travelled: stroke && !jumped ? stroke.travelled : 0,
      deepest: 0,
      before: ownHeights(field),
      uncut: ownHeights(field),
    };
    strokes.set(field, stroke);
  }
  stroke.x = x;
  stroke.way = way;
  if ((x - stroke.furthest) * stroke.direction > 0) stroke.furthest = x;
  stroke.travelled = Math.max(stroke.travelled, Math.hypot(x - stroke.startX, y - stroke.startY));
  return stroke;
}

/** Whether the pointer has come back so far that this is no trembling, but a push the other way. */
function hasTurned(stroke: Stroke, x: number, radius: number, direction: -1 | 0 | 1): boolean {
  return direction === -stroke.direction && (stroke.furthest - x) * stroke.direction > TURNED * radius;
}

/** How far ahead of the tool the bank reaches when it holds all that this can carry, px. */
export function reachOf({ deepest }: Stroke, { radius, steepness }: Tool): number {
  return (REACH_PER_RADIUS * radius + REACH_PER_DEPTH * deepest) / Math.sqrt(steepness);
}
