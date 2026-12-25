/**
 * Keeps snow out of balls (architecture, section 4.4): tells every column how high the underside and the top of the ball
 * in it are. What snow does with these two heights is in snow/around-balls.ts.
 */
import { lyingOn } from '../geometry';
import type { Ball, Surface } from '../model';
import { heightUnder } from '../snow/around-balls';
import { columnX } from '../snow/field';
import { byHeight, isDragged, soleOf } from './shape';
import { columnsUnder, isInSnow, isOver } from './under-ball';

const SHELL = 0.01; // px that a ball is thick at least, where snow passes over its very edge

// The ceiling of one field as it was, reused because this runs in every substep.
let lastCeiling = new Float64Array(0);

/**
 * Nothing may pile up inside a ball: snow fills the room under it, and then has to stand higher than the ball to pass
 * over it. The snow on a ball stays there while the ball moves under it.
 */
export function fitCeiling(surface: Surface, balls: readonly Ball[]): void {
  const field = surface.field!;
  const { ceiling, roof, gap } = field;
  const inIt = surface.active ? balls.filter((ball) => limits(ball, surface)) : [];
  if (inIt.length === 0) {
    ceiling.fill(Infinity);
    return;
  }
  if (lastCeiling.length < field.columns) lastCeiling = new Float64Array(field.columns);
  lastCeiling.set(ceiling);
  ceiling.fill(Infinity);
  roof.fill(0);
  gap.fill(0);
  // The lowest first, so that a stack counts as one thing up to its top.
  for (const ball of inIt.sort(byHeight)) limitDepth(ball, surface);
}

/** A ball in the hand, standing on this surface, or anywhere in its snow: one that snow pushes about loses its footing. */
function limits(ball: Ball, surface: Surface): boolean {
  if (!isOver(ball, surface)) return false;
  if (ball.held || ball.support === surface.id) return true;
  return isInSnow(ball, surface, ball.y + ball.radius);
}

function limitDepth(ball: Ball, surface: Surface): void {
  const field = surface.field!;
  const { ceiling, roof, gap } = field;
  const sole = soleOf(ball);
  const covers = !isDragged(ball);
  const [first, last] = columnsUnder(ball, surface);
  for (let column = first; column <= last; column++) {
    const across = columnX(surface, column) - ball.x;
    if (Math.abs(across) >= ball.radius) continue;
    const bare = surface.y + field.base[column]!;
    const half = Math.sqrt(ball.radius ** 2 - across ** 2);
    const top = bare - ball.y + half;
    const other = ceiling[column]! < Infinity;
    if (other) {
      gap[column] = Math.max(gap[column]!, top - 2 * half - roof[column]!);
    } else {
      const under = heightUnder(field, column) - lyingOn(field, column, lastCeiling[column]);
      ceiling[column] = Math.max(0, under, bare - (ball.y + Math.min(half, sole)));
    }
    // A ball held over another one leaves a gap for snow to fall into.
    if (covers && (!other || !ball.held)) roof[column] = Math.max(roof[column]!, top, ceiling[column]! + SHELL);
  }
}
