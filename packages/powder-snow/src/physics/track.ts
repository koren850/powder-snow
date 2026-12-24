/** The groove that a rolling ball leaves behind it (architecture, section 4.4). */
import { CELL, STEP, type Ball, type Scene, type Settings, type Surface } from '../model';
import { cutAbove } from '../snow/add-and-take';
import { columnIndex, columnTop, columnX } from '../snow/field';
import { growInPlace, growthOf, type SettledBall } from './ball';
import { ROLLING, sinkOf } from './shape';
import { surfaceById } from './under-ball';

const ROLL_LAYER = 4.7; // px of snow that sticks to a rolling ball that keeps all it touches
const DIGS_IN = 0.15; // s in which a ball that starts to roll comes to peel all of that layer
const STEEP_CLIMB = 0.15; // rise per px: climbing anything steeper, a ball leaves its track alone
const NEGLIGIBLE = 0.01; // px² not worth moving

/**
 * A rolling ball peels a thin layer off the snow, pressed or not, just where its front comes down on it, and so runs in
 * the groove that it leaves. The snow was at rest, so the ball slows as it takes it up.
 */
export function rollUp(balls: readonly Ball[], scene: Scene, settings: Settings): void {
  for (const ball of balls as readonly SettledBall[]) {
    // The groove deepens no faster than the ball can come down into it, or it would find itself in the air.
    ball.peeling = Math.min(peelingOf(ball), ball.peeling + STEP / DIGS_IN);
    const surface = ball.peeling > 0 && surfaceById(scene, ball.support);
    if (!surface || !surface.field) continue;
    // Where snow compacts, the track also gives what elsewhere is taken from the band the ball sinks into.
    const band = surface.field.yields > 0 ? sinkOf(ball.radius) : 0;
    peel(ball, surface, ball.peeling * (ROLL_LAYER + band) * settings.pickup, settings);
  }
}

/** The share of a full layer that sticks to a ball. It comes in gradually, or a ball slowing down would meet a step. */
function peelingOf(ball: Ball): number {
  if (ball.asleep || ball.held || ball.level !== 1) return 0;
  const travel = Math.abs(ball.x - ball.previousX);
  // Downhill is where a ball grows best; only a groove behind a climbing ball would upset how it rolls back.
  return ball.previousY - ball.y > STEEP_CLIMB * travel ? 0 : Math.min(1, travel / (STEP * ROLLING));
}

/**
 * Takes the layer in the shape of the ball's front: where the ball is to stand after the next step all of it is gone,
 * and further ahead as much as the outline has come down. So each column gives the same layer in the end, and only once.
 */
function peel(ball: SettledBall, surface: Surface, layer: number, settings: Settings): void {
  const field = surface.field!;
  const travel = ball.x - ball.previousX;
  const direction = Math.sign(travel);
  const patch = Math.sqrt(2 * ball.radius * sinkOf(ball.radius));
  const to = ball.x + travel + direction * patch;
  // On from where it left off, even after a halt or a little rocking: peeled twice, a column would become a hole.
  const isNear = Math.abs(ball.peeledTo - to) < ball.radius + 2 * Math.abs(travel);
  const from = isNear ? ball.peeledTo : ball.x - travel;
  if ((to - from) * direction <= 0) return;
  ball.peeledTo = to;
  /** Px that a column has given once the ball has come this far, `ahead` px short of it. */
  const given = (ahead: number) => Math.max(0, layer - Math.max(0, ahead) ** 2 / (2 * ball.radius));
  const last = columnIndex(surface, to + direction * Math.sqrt(2 * ball.radius * layer));
  for (let column = columnIndex(surface, from); (last - column) * direction >= 0; column += direction) {
    if (column < 0 || column >= field.columns) continue;
    const x = columnX(surface, column);
    const due = given((x - to) * direction) - given((x - from) * direction);
    const gained = growthOf(ball, Math.min(due, field.depth[column]!) * CELL, settings);
    if (gained <= NEGLIGIBLE) continue;
    // Packed snow holds more in each px of height, so it is cut less deep for the same amount.
    const fluffy = field.depth[column]! - field.packed[column]!;
    const cut = gained / CELL - Math.max(0, gained / CELL - fluffy) * field.give;
    growInPlace(ball, cutAbove(surface, column, columnTop(surface, column) + cut));
  }
}
