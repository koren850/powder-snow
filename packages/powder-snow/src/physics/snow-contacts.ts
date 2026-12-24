/**
 * Where a ball touches lying snow (architecture, section 4.4). The snow is a line through one point per column; a ball
 * rests on the nearest point to its left and the nearest to its right, which holds it still in a dip.
 */
import { clamp } from '../math';
import { CELL, type Ball, type Surface } from '../model';
import { isCovered, supportAt } from '../snow/around-balls';
import { columnAt, columnX, firmHeight, standsAbove } from '../snow/field';
import { outlineY, sinkOf, soleOf } from './shape';

// Read once: the test runner looks an import up again at every call, and these are the hottest loops.
const lineOf = supportAt;
const middleOf = columnX;

const BARE = 0.05; // px of depth under which a column is bare: the element itself holds the ball there

const FLOOR_NORMAL = -0.9; // a point whose push is within 25 degrees of straight up

// Loose snow carries a ball up the slope it is on, and up this much more rise per px, about 6 degrees. Snow standing
// higher than that on either side gives way. A resting ball holds on 8 degrees, so none rolls back out of its bank.
const CLIMB = 0.1;
const PRESSED = 1; // px that a ball at rest may be inside the snow that carries it, as a landing leaves it
const RESTING = 5; // px/s under which it is at rest; one on the move would climb a bank by that much again and again
const STEEPEST = 1; // rise per px; a steeper reading is a wall, not the slope a ball is on

export interface SnowPoint {
  normalX: number; // from the snow to the ball's centre, never pointing down
  normalY: number;
  gap: number;
}

/** What the snow of one surface does under a ball. */
export interface Bed {
  sole: number; // world y of the ball's lowest point
  inside: number; // px that the ball may be inside the snow that carries it
  left: number; // rise per px that loose snow carries the ball up on this side; NaN until it is needed
  right: number;
}

export function bedOf(ball: Ball): Bed {
  const inside = Math.abs(ball.vx) < RESTING ? PRESSED : 0;
  return { sole: ball.y + soleOf(ball), inside, left: NaN, right: NaN };
}

function climbOn(side: -1 | 1, ball: Ball, bed: Bed, surface: Surface): number {
  const known = side < 0 ? bed.left : bed.right;
  if (!Number.isNaN(known)) return known;
  const climb = fallTo(side < 0 ? 1 : -1, ball, bed.sole, surface) + CLIMB;
  if (side < 0) bed.left = climb;
  else bed.right = climb;
  return climb;
}

/** How steeply the snow falls away on one side of a ball, which is the slope it climbs on the other. */
function fallTo(side: -1 | 1, ball: Ball, sole: number, surface: Surface): number {
  const { x, radius } = ball;
  const lineAt = (at: number) => lineOf(surface, columnAt(surface, at), sinkOf(radius));
  const under = Math.max(sole, lineAt(x)); // snow lying over a buried ball says nothing about what is under it
  // Looked at over two lengths: what a ball has just pressed under itself is not yet a slope it is climbing.
  const near = (lineAt(x + side * radius) - under) / radius;
  const far = (lineAt(x + 2 * side * radius) - under) / (2 * radius);
  const fall = Math.min(near, far);
  return Number.isFinite(fall) ? clamp(fall, 0, STEEPEST) : 0;
}

/**
 * World y at which a column carries a ball: the line it presses loose snow down to. Loose snow standing higher than
 * the ball can climb gives way and carries it no higher than that, so that the ball sinks into a bank, ploughs through
 * it or stops in it, and is neither lifted by it nor pushed back.
 */
export function bearingAt(ball: Ball, bed: Bed, surface: Surface, column: number): number {
  const line = lineOf(surface, column, sinkOf(ball.radius));
  if (line >= bed.sole - bed.inside || line === Infinity) return line;
  const field = surface.field!;
  const across = middleOf(surface, column) - ball.x;
  // Only what is right under it: snow slumping against its sides would work its way in and jack it up.
  const inside = Math.abs(across) <= CELL ? bed.inside : 0;
  const ramp = bed.sole - Math.abs(across) * climbOn(across < 0 ? -1 : 1, ball, bed, surface);
  // A ball at rest is climbing nothing: a ramp through its underside would lift it, and the higher it came the steeper
  // its slope would look, until it stood on top of the bank it had stopped in.
  const carried = bed.inside > 0 ? Math.max(ramp, outlineY(ball, across)) : ramp;
  const limit = Math.min(carried, surface.y + field.base[column]! - firmHeight(field, column));
  return line < limit - inside ? limit : line;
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

  if (!standsAbove(surface, ball.y + reach, first, last + 1)) return;

  const bed = bedOf(ball);
  let left: SnowPoint | null = null;
  let right: SnowPoint | null = null;
  // The floor under the ball, kept apart: a wall nearer on the same side would take its place and the ball would sink.
  let floor: SnowPoint | null = null;
  // The segments from the column before, this one and the next: the height each starts at, and how far along it the
  // ball's centre lies, 0 at its start and 1 at its end. NaN where there is no segment.
  let startY = bearingAt(ball, bed, surface, first);
  let endY = bearingAt(ball, bed, surface, first + 1);
  let before = first > 0 ? along(ball, surface, first - 1, bearingAt(ball, bed, surface, first - 1), startY) : NaN;
  let here = along(ball, surface, first, startY, endY);
  for (let column = first; column <= last; column++) {
    const afterY = column < field.columns - 2 ? bearingAt(ball, bed, surface, column + 2) : Infinity;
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
    // Snow that has run over the ball lies against it on all sides: that does not push it out.
    if (isCovered(field, column) !== isCovered(field, column + 1)) continue;

    const startX = middleOf(surface, column);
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
  return ((ball.x - middleOf(surface, column)) * CELL + (ball.y - startY) * rise) / (CELL * CELL + rise * rise);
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
