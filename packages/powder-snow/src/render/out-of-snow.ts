/** The part of a ball that can be seen above the snow in front of it (snow-front.ts). */
import { heightOf, lyingOn } from '../geometry';
import { clamp } from '../math';
import { CELL, type Ball, type SnowField, type Surface } from '../model';
import { CLOSES, type Fronts } from './snow-front';

/** Of a ball's radius, to each side: with all that is drawn round it, its arms reach furthest. */
export const ROOM_FOR_ARMS = 2.5;
const HIDDEN = 2; // px of a ball behind the snow that are not worth cutting off
const SLACK = 1; // px by which the snow's columns may differ from the ball's own outline
const OVERLAP = 1; // px that a ball goes on behind the edge of the snow, as that is drawn smoothed,
const STEEPEST = 8; // px that the cut climbs from one column to the next: no steeper than a smoothed cliff is drawn

/**
 * Where a ball shows: above the snow in front of it. Null when none hides any of it, which is nearly always, and for a
 * ball in the hand, which has to be seen.
 */
export function outOfSnow(ball: Ball, fronts: Fronts): Path2D | null {
  if (ball.held) return null;
  for (const [surface, front] of fronts) {
    const heights = closedOver(ball, surface, front);
    if (isHiding(ball, surface, heights)) return openAbove(ball, surface, heights);
  }
  return null;
}

/**
 * The snow in front of balls side by side is worked out for all of them together. One that lies buried among them would
 * show as a slice, so before it the snow stands as high as it lies there, the more so the thicker it lies on that ball.
 */
function closedOver(ball: Ball, surface: Surface, front: Float64Array): Float64Array {
  const field = surface.field!;
  const [first, last] = columnsWithin(ball.x - ball.radius, ball.x + ball.radius, surface, field);
  const middle = Math.floor((first + last) / 2);
  // On balls one above another the snow is not where the columns say it is.
  const isStacked = field.roof[middle]! - field.ceiling[middle]! > 2 * ball.radius + SLACK;
  if (isStacked || !hasNeighbour(field, first, last)) return front;
  const onIt = Array.from({ length: last - first + 1 }, (_, index) => first + index).filter((column) => {
    const across = surface.x + field.start + (column + 0.5) * CELL - ball.x;
    const middleAt = surface.y + field.base[column]! - ball.y;
    const topAt = middleAt + Math.sqrt(Math.max(0, ball.radius ** 2 - across ** 2));
    const roof = field.roof[column]!;
    // Lower than its middle it is the roof of another ball, and this one is in the air above.
    return roof <= topAt + SLACK && roof >= middleAt - SLACK;
  });
  const lying = onIt.reduce((sum, column) => sum + lyingOn(field, column), 0) / (last - first + 1);
  const covered = Math.min(1, lying / (CLOSES * ball.radius)) ** 2;
  if (covered === 0) return front;
  const closed = front.slice();
  for (const column of onIt) closed[column]! += covered * Math.max(0, heightOf(field, column) - front[column]!);
  return closed;
}

/** Whether another ball stands in the snow right beside these columns. */
function hasNeighbour(field: SnowField, first: number, last: number): boolean {
  return field.ceiling[first - 1]! < Infinity || field.ceiling[last + 1]! < Infinity;
}

/** All that is above the snow in front, round the ball. */
function openAbove(ball: Ball, surface: Surface, heights: Float64Array): Path2D {
  const field = surface.field!;
  // Wide enough for the arms, and past the outline on all sides.
  const reach = ROOM_FOR_ARMS * ball.radius;
  const open = new Path2D();
  open.moveTo(ball.x - reach, ball.y - reach);
  const [first, last] = columnsWithin(ball.x - reach, ball.x + reach, surface, field);
  const edges: number[] = [];
  for (let column = first; column <= last; column++) edges.push(edgeOf(surface, heights, column));
  for (let i = 1; i < edges.length; i++) edges[i] = Math.max(edges[i]!, edges[i - 1]! - STEEPEST);
  for (let i = edges.length - 2; i >= 0; i--) edges[i] = Math.max(edges[i]!, edges[i + 1]! - STEEPEST);
  // Past the ends of the snow nothing is in front of the ball.
  const left = surface.x + field.start;
  const right = left + field.columns * CELL;
  open.lineTo(ball.x - reach, left > ball.x - reach ? ball.y + reach : edges[0]!);
  if (left > ball.x - reach) open.lineTo(left, ball.y + reach);
  edges.forEach((edge, index) =>
    open.lineTo(surface.x + field.start + (first + index + 0.5) * CELL, Math.min(ball.y + reach, edge)),
  );
  if (right < ball.x + reach) open.lineTo(right, ball.y + reach);
  open.lineTo(ball.x + reach, right < ball.x + reach ? ball.y + reach : edges.at(-1)!);
  open.lineTo(ball.x + reach, ball.y - reach);
  // The lip of snow past either end of the element hides only what is behind it, not what is below. From right to left,
  // so that these wind as the rest does.
  open.rect(surface.x, surface.y + field.base[0]!, left - surface.x, reach);
  open.rect(right, surface.y + field.base.at(-1)!, surface.x + surface.width - right, reach);
  return open;
}

/** World y down to which a ball is drawn in a column. */
function edgeOf(surface: Surface, heights: Float64Array, column: number): number {
  return surface.y + surface.field!.base[column]! - heights[column]! + OVERLAP;
}

function columnsWithin(from: number, to: number, surface: Surface, field: SnowField): [number, number] {
  const columnAt = (x: number) => clamp(Math.floor((x - surface.x - field.start) / CELL), 0, field.columns - 1);
  return [columnAt(from), columnAt(to)];
}

/** Whether the snow in front stands higher than the underside of the ball anywhere. */
function isHiding(ball: Ball, surface: Surface, heights: Float64Array): boolean {
  const field = surface.field!;
  const [middle] = columnsWithin(ball.x, ball.x, surface, field);
  if (ball.y > surface.y + field.base[middle]!) return false; // it is below this surface, or beside it
  const [first, last] = columnsWithin(ball.x - ball.radius, ball.x + ball.radius, surface, field);
  for (let column = first; column <= last; column++) {
    const across = surface.x + field.start + (column + 0.5) * CELL - ball.x;
    if (field.ceiling[column] === Infinity || Math.abs(across) >= ball.radius) continue;
    const underside = ball.y + Math.sqrt(ball.radius ** 2 - across ** 2);
    if (surface.y + field.base[column]! - heights[column]! < underside - HIDDEN) return true;
  }
  return false;
}
