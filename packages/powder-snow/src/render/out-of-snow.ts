/** The part of a ball that can be seen above the snow in front of it (snow-front.ts). */
import { clamp } from '../math';
import { CELL, type Ball, type SnowField, type Surface } from '../model';
import type { Fronts } from './snow-front';

/** Of a ball's radius, to each side: with all that is drawn round it, its arms reach furthest. */
export const ROOM_FOR_ARMS = 2.5;
const HIDDEN = 2; // px of a ball behind the snow that are not worth cutting off
const OVERLAP = 1; // px that a ball goes on behind the edge of the snow, as that is drawn smoothed

/**
 * Where a ball shows: above the snow in front of it. Null when none hides any of it, which is nearly always, and for a
 * ball in the hand, which has to be seen.
 */
export function outOfSnow(ball: Ball, fronts: Fronts): Path2D | null {
  if (ball.held) return null;
  for (const [surface, heights] of fronts) {
    if (isHiding(ball, surface, heights)) return openAbove(ball, surface, heights);
  }
  return null;
}

/** All that is above the snow in front, round the ball. */
function openAbove(ball: Ball, surface: Surface, heights: Float64Array): Path2D {
  const field = surface.field!;
  // Wide enough for the arms, and past the outline on all sides.
  const reach = ROOM_FOR_ARMS * ball.radius;
  const open = new Path2D();
  open.moveTo(ball.x - reach, ball.y - reach);
  const [first, last] = columnsWithin(ball.x - reach, ball.x + reach, surface, field);
  open.lineTo(ball.x - reach, edgeOf(surface, heights, first));
  for (let column = first; column <= last; column++) {
    open.lineTo(
      surface.x + field.start + (column + 0.5) * CELL,
      Math.min(ball.y + reach, edgeOf(surface, heights, column)),
    );
  }
  open.lineTo(ball.x + reach, edgeOf(surface, heights, last));
  open.lineTo(ball.x + reach, ball.y - reach);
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
