/**
 * The hollow that a landing ball knocks into snow that does not compact (architecture, section 4.12): what lay there
 * becomes its rim. Snow that compacts is packed instead, in crush.ts.
 */
import { heightOf } from '../geometry';
import type { Ball, Scene, Settings, Surface } from '../model';
import { cutAbove } from '../snow/add-and-take';
import { columnTop, columnX, firmHeight, firstColumn, lastColumn, nearestColumn } from '../snow/field';
import type { SettledBall } from './ball';
import type { Debris } from './burst';
import { hardnessOf, raisePuff, throwOut } from './rim';
import { LANDING_SPEED, soleOf } from './shape';
import type { Contact } from './solver';
import { surfaceById } from './under-ball';

const STRAIGHT_DOWN = -0.9; // a contact this upright holds the ball from below
const HOLLOW = 0.35; // of the ball's radius, at the hardest landing: a dent to see, that hides no more than the foot of the ball
const THIN = 3; // px of loose snow under the ball with less than which nothing gives way: crumbs on a firm floor
const LEFT_UNDER = 0.5; // of the loose snow stays under the ball
const SINKING = 0.4; // of its speed a ball that does not bounce keeps as it goes down into the hollow

/**
 * A ball that survives landing on snow that does not compact knocks a hollow into it and goes on down. Call it once
 * the blow has been judged: the hollow must not soften it, as how far a ball can fall is measured. Returns whether the
 * snow gave way, so that this contact does not stop the ball.
 */
export function dentSnow(
  contact: Contact,
  scene: Scene,
  settings: Settings,
  debris: Debris,
  random: () => number,
  h: number,
): boolean {
  const { a: ball, closing, gap, normalY, soft } = contact;
  if (closing <= LANDING_SPEED || !soft || ball.held || normalY > STRAIGHT_DOWN || gap > closing * h) return false;
  // One landing, one hollow: the bottom of it stops what is left of the fall.
  if ((ball as SettledBall).landed) return false;
  const surface = surfaceById(scene, contact.surfaceId);
  if (!surface?.field || surface.field.yields > 0) return false;
  const under = nearestColumn(surface, ball.x);
  if (heightOf(surface.field, under) - firmHeight(surface.field, under) < THIN) return false;
  const depth = HOLLOW * ball.radius * hardnessOf(closing);
  const floor = ball.y + soleOf(ball) + gap;
  const thrown = hollowOut(ball, surface, floor + depth);
  if (thrown <= 0) return false;
  raisePuff(ball, floor, closing, settings.spray, debris, random);
  throwOut(ball, surface, thrown, closing, settings.spray, debris, random);
  ball.vy *= SINKING + (1 - SINKING) * settings.bounce;
  (ball as SettledBall).landed = true;
  return true;
}

/** Cuts loose snow to the round of the ball, down to `bottom`. Returns the area taken. */
function hollowOut(ball: Ball, surface: Surface, bottom: number): number {
  const field = surface.field!;
  const first = firstColumn(surface, ball.x - ball.radius);
  const last = lastColumn(surface, ball.x + ball.radius);
  let taken = 0;
  for (let column = first; column <= last; column++) {
    const across = columnX(surface, column) - ball.x;
    if (Math.abs(across) >= ball.radius) continue;
    const loose = heightOf(field, column) - firmHeight(field, column);
    const deepest = columnTop(surface, column) + loose * (1 - LEFT_UNDER);
    const round = bottom - ball.radius + Math.sqrt(ball.radius ** 2 - across ** 2);
    taken += cutAbove(surface, column, Math.min(round, deepest));
  }
  return taken;
}
