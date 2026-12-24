/**
 * Balls taking the snow inside them (architecture, section 4.4). What a ball stands on becomes pressed, so it cannot
 * dig itself down; the rest of what it covers stays as it was, so it never has to climb what it has just cut.
 */
import { heightOf } from '../geometry';
import { clamp } from '../math';
import { CELL, STEP, type Ball, type Grip, type Scene, type Settings, type Spill, type Surface } from '../model';
import {
  addSnow,
  amountBelow,
  columnTop,
  columnX,
  firmHeight,
  restingX,
  supportAt,
  takeAbove,
  topAt,
} from '../snow/field';
import { pourBank } from '../snow/heap';
import { bankHeight, spillOverEnd } from '../snow/plough';
import { metDepths } from './hand-forces';
import { growthOf, setBallArea, sinkOf, soleOf, type SettledBall } from './shape';

const STEEPEST = 1; // rise per px; a steeper reading is a wall beside the ball, not the ground under it
const REACHED = 0.1; // px short of the support line that still counts as standing on it
const NEGLIGIBLE = 0.01; // px² not worth moving
const STANDING = 5; // px/s under which a ball pushes its heap to both sides
const BANK_ON_BALL = 0.25; // of a held ball's radius, which its bank stands higher than the pointer's
// Rise per px of that bank under the ball's front: gentle enough that a ball let go on the move rides up it.
const AGAINST_BALL = 1;
const BANK_CROWN = 2; // and is steeper for its length, as so broad a face holds it up
const BANK_FROM = 0.7; // of a held ball's radius ahead of its middle, where its bank begins, under its front
const HEAP_SPREAD = 6; // px, the least half width of the heap pushed ahead
const ROLL_LAYER = 4.7; // px of the track behind that sticks to a rolling ball that keeps all it touches
const STEEP_CLIMB = 0.15; // rise per px: climbing anything steeper, a ball leaves its track alone
const ROLLING = 45; // px/s under which nothing sticks, or a ball rocking in place would wear a hole
// The pick-up from which a rolling ball keeps all it presses; below it the share falls evenly to nothing. 0.75 is the
// default, so that by default nothing is left lying in a rolling ball's way.
const KEEPS_ALL = 0.75;

export function stampBalls(
  balls: readonly Ball[],
  scene: Scene,
  settings: Settings,
  spill: Spill,
  grip: Grip | null = null,
): void {
  for (const surface of scene.surfaces) surface.field?.ceiling.fill(Infinity);

  const pushed: { ball: Ball; surface: Surface; area: number }[] = [];
  for (const ball of balls) {
    for (const surface of scene.surfaces) {
      if (!surface.active || !isOver(ball, surface)) continue;
      // Where snow compacts, a free ball packs what it meets instead of taking it (physics/crush.ts).
      const packs = surface.field!.yields > 0 && !ball.held;
      const taken = ball.asleep || packs ? 0 : takeLoose(ball, surface);
      if (taken > 0) {
        // A crumb too small to push stays with the ball: thrown away each time, it would add up.
        const rest = taken - growthOf(ball, taken * keptShare(ball, settings), settings);
        const worthPushing = rest > NEGLIGIBLE;
        gather(ball, worthPushing ? taken - rest : taken);
        if (worthPushing) pushed.push({ ball, surface, area: rest });
      }
      limitDepth(ball, surface);
    }
  }
  // Only now that every ball has set its ceiling can the heaps go down without landing inside one.
  for (const { ball, surface, area } of pushed) {
    // On the ground the held ball climbs what it pushes, and the loose round heap ahead is what it can climb.
    const shoves = grip?.ball === ball && surface.kind !== 'ground' && Math.abs(ball.vx) > STANDING;
    if (shoves) shoveAhead(grip, surface, area, settings, spill);
    else pushAhead(ball, surface, area, settings.steepness, spill);
  }
}

/** More of what a ball rolls over sticks to it than of what it shoves: a surplus left lying would be a bump. */
function keptShare(ball: Ball, settings: Settings): number {
  const rolls = !ball.held && Math.abs(ball.vx) >= ROLLING;
  return rolls ? Math.min(1, settings.pickup / KEEPS_ALL) : settings.pickup;
}

/**
 * A rolling ball peels a thin layer off the track it has just left, pressed or not. Taken from behind, so that the
 * snow under it stays as it is and it cannot dig itself in. The snow was at rest, so the ball slows as it takes it up.
 */
export function rollUp(balls: readonly Ball[], scene: Scene, settings: Settings): void {
  for (const ball of balls) {
    if (ball.asleep || ball.held || ball.level !== 1) continue;
    const travel = ball.x - ball.previousX;
    // Comes in gradually, or a ball slowing down would end its groove in a step.
    const eagerness = clamp(Math.abs(travel) / (STEP * ROLLING) - 1, 0, 1);
    // Downhill is where a ball grows best; only a groove behind a climbing ball would upset how it rolls back.
    if (eagerness === 0 || ball.previousY - ball.y > STEEP_CLIMB * Math.abs(travel)) continue;
    const surface = scene.surfaces.find((candidate) => candidate.id === ball.support);
    if (!surface?.field) continue;
    // Where snow compacts, the track also gives what elsewhere is taken from the band the ball sinks into.
    const band = surface.field.yields > 0 ? sinkOf(ball.radius) : 0;
    takeTrack(ball as SettledBall, surface, eagerness * (ROLL_LAYER + band) * settings.pickup, settings);
  }
}

/** Every column the ball's tail passed in this step gives the same layer, so that a fast ball leaves no teeth. */
function takeTrack(ball: SettledBall, surface: Surface, layer: number, settings: Settings): void {
  const field = surface.field!;
  const direction = Math.sign(ball.x - ball.previousX);
  const tail = direction * (ball.radius + CELL);
  // On from where the last step left off: a ball that has just grown has a longer tail, which must not reach back into
  // columns already picked up, or they would be dug twice.
  let from = ball.previousX - tail;
  const taken = (ball.tailX - from) * direction;
  if (taken > 0 && taken < 2 * CELL) from = ball.tailX;
  const to = direction * Math.max(direction * from, direction * (ball.x - tail));
  ball.tailX = to;
  const last = columnIndex(surface, to);
  for (let column = columnIndex(surface, from) + direction; (last - column) * direction >= 0; column += direction) {
    if (column < 0 || column >= field.columns) continue;
    const gained = growthOf(ball, Math.min(layer, field.depth[column]!) * CELL, settings);
    if (gained <= NEGLIGIBLE) continue;
    // Packed snow holds more in each px of height, so it is cut less deep for the same amount.
    const fluffy = field.depth[column]! - field.packed[column]!;
    const cut = gained / CELL - Math.max(0, gained / CELL - fluffy) * field.give;
    gather(ball, takeAbove(surface, column, columnTop(surface, column) + cut));
  }
}

/**
 * A ball that stands on something grows round its underside, not into it. Left where it was, it would overlap the
 * snow by the growth, and the lift out would jolt a fast ball off the ground.
 */
function gather(ball: Ball, area: number): void {
  const before = ball.radius;
  setBallArea(ball, ball.area + area);
  if (ball.support >= 0 && ball.level === 1 && !ball.held) ball.y -= ball.radius - before;
}

/** Whether the ball is in the space above this surface where its snow lies. */
export function isOver(ball: Ball, surface: Surface): boolean {
  const field = surface.field;
  if (!field) return false;
  const from = surface.x + field.start;
  if (ball.x + ball.radius < from || ball.x - ball.radius > from + field.columns * CELL) return false;
  const column = clamp(Math.floor((ball.x - from) / CELL), 0, field.columns - 1);
  return ball.y <= surface.y + field.base[column]!;
}

function takeLoose(ball: Ball, surface: Surface): number {
  const field = surface.field!;
  const patch = ball.held ? null : footing(ball, surface);
  const standing = ball.support === surface.id && ball.level === 1;
  let area = 0;
  const [first, last] = columnsUnder(ball, surface);
  for (let column = first; column <= last; column++) {
    const x = columnX(surface, column);
    const across = x - ball.x;
    if (Math.abs(across) >= ball.radius) continue;
    const bare = surface.y + field.base[column]!;
    const top = bare - heightOf(field, column);
    const firm = field.firm[column]!;
    const pressing = patch !== null && Math.abs(x - patch.x) <= patch.halfWidth;

    if (pressing) {
      // Pressed to the line that already holds the ball, or less: pressing never lowers it, so no digging down.
      const line = top + Math.min(bare - top - firmHeight(field, column), sinkOf(ball.radius));
      const bottom = patch.y + patch.slope * (x - patch.x);
      const reached = bottom >= line - REACHED;
      // Otherwise the ball is still on its way into the snow, unless it already stands here: then this is a
      // hollow under it, which is pressed as it is, or the track would be left full of holes.
      if (!reached && !standing) continue;
      const cut = reached ? line : Math.max(bottom, top);
      if (top < cut) area += takeAbove(surface, column, cut);
      // Nor may pressing raise it under a rolling ball: the columns just ahead would become a ramp that throws it into
      // the air. Under one at rest all is pressed, or the wind would blow its footing away and keep waking it.
      const below = Math.abs(ball.vx) >= ROLLING ? amountBelow(field, column, bare - line) : field.depth[column]!;
      field.firm[column] = Math.min(below, field.depth[column]!);
    } else {
      // A free ball only takes loose snow, and leaves the band it can still press into: cut any lower, the snow
      // line would drop away under it. A held one is driven by the hand and scrapes everything.
      let cut = outlineY(ball, across);
      if (!ball.held) cut = Math.min(cut - sinkOf(ball.radius), bare - firmHeight(field, column));
      if (top >= cut) continue;
      area += takeAbove(surface, column, cut);
      field.firm[column] = Math.min(firm, field.depth[column]!);
    }
  }
  return area;
}

/** The flat patch a resting ball presses: where it is, which way it slopes and how wide it is. */
function footing(ball: Ball, surface: Surface): { x: number; y: number; slope: number; halfWidth: number } {
  const sink = sinkOf(ball.radius);
  const sole = soleOf(ball);
  const reach = ball.radius / 2;
  const left = supportAt(surface, columnUnder(surface, ball.x - reach), sink);
  const right = supportAt(surface, columnUnder(surface, ball.x + reach), sink);
  const rise = left === Infinity || right === Infinity ? 0 : (right - left) / (2 * reach);
  const slope = clamp(rise, -STEEPEST, STEEPEST);
  const length = Math.hypot(1, slope);
  return {
    x: ball.x - (sole * slope) / length,
    y: ball.y + sole / length,
    slope,
    halfWidth: Math.max(Math.sqrt(2 * ball.radius * sink), Math.sqrt(ball.radius ** 2 - sole ** 2)),
  };
}

/** Nothing may pile up inside a ball that is standing or held there. */
function limitDepth(ball: Ball, surface: Surface): void {
  if (!ball.held && ball.support !== surface.id) return;
  const field = surface.field!;
  const [first, last] = columnsUnder(ball, surface);
  for (let column = first; column <= last; column++) {
    const across = columnX(surface, column) - ball.x;
    if (Math.abs(across) >= ball.radius) continue;
    const room = surface.y + field.base[column]! - outlineY(ball, across);
    const limit = Math.max(0, room, firmHeight(field, column));
    field.ceiling[column] = Math.min(field.ceiling[column]!, limit);
  }
}

/** The underside of the ball, `across` px from its centre. */
function outlineY(ball: Ball, across: number): number {
  return ball.y + Math.min(Math.sqrt(ball.radius ** 2 - across ** 2), soleOf(ball));
}

function columnsUnder(ball: Ball, surface: Surface): [number, number] {
  return [columnUnder(surface, ball.x - ball.radius), columnUnder(surface, ball.x + ball.radius)];
}

function columnUnder(surface: Surface, x: number): number {
  return clamp(columnIndex(surface, x), 0, surface.field!.columns - 1);
}

/** The column under `x`, which may lie outside the field. */
function columnIndex(surface: Surface, x: number): number {
  return Math.floor((x - surface.x - surface.field!.start) / CELL);
}

/** A ball held on an element drives a bank before it, of the same shape as the one the pointer pushes. */
function shoveAhead(grip: Grip, surface: Surface, area: number, settings: Settings, spill: Spill): void {
  const { ball } = grip;
  const direction = ball.vx > 0 ? 1 : -1;
  const before = metDepths(surface, grip);
  const from = ball.x + direction * BANK_FROM * ball.radius;
  // A ball is a broader face than the pointer, and its bank stands that much higher up it.
  const height = bankHeight(surface, before, from, direction, area, settings.steepness) + BANK_ON_BALL * ball.radius;
  const under = columnUnder(surface, ball.x);
  const floor = heightOf(surface.field!, under);
  const left = pourBank(surface, {
    from,
    direction,
    area,
    floor,
    before,
    height,
    dense: false, // it crumbles off the ball as it lay
    crown: BANK_CROWN,
    lean: AGAINST_BALL,
    steepness: settings.steepness,
  });
  if (left > 0) spillOverEnd(surface, direction, ball.y, left, spill);
}

/**
 * What the ball did not keep lands as a loose heap, or falls over the edge: behind a rolling ball, out of its way,
 * and to both sides of one that stands or is held still.
 */
function pushAhead(ball: Ball, surface: Surface, area: number, steepness: number, spill: Spill): void {
  const direction = Math.abs(ball.vx) > STANDING ? Math.sign(ball.vx) : 0;
  const sides = direction === 0 ? [-1, 1] : [ball.held ? direction : -direction];
  for (const side of sides) {
    const share = area / sides.length;
    // As broad as the ball that pushes it, or a heap pushed slowly stands up as a nub.
    const spread = Math.max(HEAP_SPREAD, ball.held ? ball.radius : 0, Math.sqrt(2 * share));
    const x = restingX(surface, ball.x + side * (ball.radius + spread), steepness);
    const refused = addSnow(surface, x, share, spread);
    if (refused <= 0) continue;
    const top = topAt(surface, x);
    spill(x, top === Infinity ? ball.y : top - 1, refused, ball.vx);
  }
}
