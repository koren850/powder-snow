/**
 * Where a ball touches lying snow (architecture, section 4.4). The snow is a line through one point per column; a ball
 * rests on the nearest point to its left and the nearest to its right, which holds it still in a dip.
 */
import { clamp } from '../math';
import { CELL, type Ball, type Surface } from '../model';
import { columnX, supportAt } from '../snow/field';
import { sinkOf, soleOf } from './shape';

const BARE = 0.05; // px of depth under which a column is bare: the element itself holds the ball there

const FLOOR_NORMAL = -0.9; // a point whose push is within 25 degrees of straight up

export interface SnowPoint {
  normalX: number; // from the snow to the ball's centre, never pointing down
  normalY: number;
  gap: number;
}

/** Calls `found` for each point of this surface's snow that the ball touches or is about to. */
export function findSnowPoints(ball: Ball, surface: Surface, margin: number, found: (point: SnowPoint) => void): void {
  const field = surface.field;
  if (!field) return;
  const sole = soleOf(ball);
  const reach = sole + margin;
  const offset = surface.x + field.start + CELL / 2;
  const first = Math.max(0, Math.floor((ball.x - reach - offset) / CELL));
  const last = Math.min(field.columns - 2, Math.floor((ball.x + reach - offset) / CELL));
  if (first > last) return;

  // A ball lower than the bare top is beside or under the element, not in its snow.
  const under = clamp(Math.floor((ball.x - offset) / CELL + 0.5), 0, field.columns - 1);
  if (ball.y > surface.y + field.base[under]!) return;

  const sink = sinkOf(ball.radius);
  let left: SnowPoint | null = null;
  let right: SnowPoint | null = null;
  // The floor under the ball, kept apart: a wall nearer on the same side would take its place and the ball would sink.
  let floor: SnowPoint | null = null;
  // The segments from the column before, this one and the next: the height each starts at, and how far along it the
  // ball's centre lies, 0 at its start and 1 at its end. NaN where there is no segment.
  let startY = supportAt(surface, first, sink);
  let endY = supportAt(surface, first + 1, sink);
  let before = first > 0 ? along(ball, surface, first - 1, supportAt(surface, first - 1, sink), startY) : NaN;
  let here = along(ball, surface, first, startY, endY);
  for (let column = first; column <= last; column++) {
    const afterY = column < field.columns - 2 ? supportAt(surface, column + 2, sink) : Infinity;
    const next = along(ball, surface, column + 1, endY, afterY);
    // The end of a segment is a point of its own only where the line bends over there. Where the neighbouring segment
    // comes nearer the ball further on, counting it would make flat snow push back at a fast ball like a ramp.
    const passedOn = (here < 0 && before < 1) || (here > 1 && next > 0);
    const at = here;
    const fromY = startY;
    const rise = endY - startY;
    before = here;
    here = next;
    startY = endY;
    endY = afterY;
    if (Number.isNaN(at) || passedOn) continue;
    if (field.depth[column]! < BARE && field.depth[column + 1]! < BARE) continue;

    const startX = columnX(surface, column);
    if (ball.x >= startX && ball.x < startX + CELL) {
      const lineY = fromY + (rise * (ball.x - startX)) / CELL;
      // The centre is under the snow line: the only way out is up.
      if (ball.y > lineY) return found({ normalX: 0, normalY: -1, gap: lineY - ball.y - sole });
    }
    const nearest = clamp(at, 0, 1);
    const pointX = startX + nearest * CELL;
    const point = toPoint(ball.x - pointX, ball.y - (fromY + nearest * rise), sole);
    if (point.gap >= margin) continue;
    if (point.normalY < FLOOR_NORMAL && (!floor || point.gap < floor.gap)) floor = point;
    if (pointX < ball.x) {
      if (!left || point.gap < left.gap) left = point;
    } else if (!right || point.gap < right.gap) right = point;
  }
  if (left) found(left);
  if (right) found(right);
  if (floor && floor !== left && floor !== right) found(floor);
}

/** How far along the segment that starts in this column the ball's centre lies. */
function along(ball: Ball, surface: Surface, column: number, startY: number, endY: number): number {
  if (startY === Infinity || endY === Infinity) return NaN;
  const rise = endY - startY;
  return ((ball.x - columnX(surface, column)) * CELL + (ball.y - startY) * rise) / (CELL * CELL + rise * rise);
}

function toPoint(dx: number, dy: number, sole: number): SnowPoint {
  const distance = Math.hypot(dx, dy) || 1e-6;
  let normalX = dx / distance;
  let normalY = dy / distance;
  if (normalY > 0) {
    // Snow never pulls or presses a ball downwards: beside a wall of snow the push is sideways.
    normalX = dx < 0 ? -1 : 1;
    normalY = 0;
  }
  return { normalX, normalY, gap: distance - sole };
}
