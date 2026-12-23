/**
 * Balls taking the loose snow inside them (architecture, section 4.4). What a ball stands on becomes pressed, so it
 * cannot dig itself down; the rest of what it covers stays as it was, so it never has to climb what it has just cut.
 */
import { clamp } from '../math';
import { CELL, type Ball, type Scene, type Settings, type Spill, type Surface } from '../model';
import { addSnow, columnAt, columnTop, columnX, supportAt, takeAbove, topAt } from '../snow/field';
import { growthOf, setBallArea, sinkOf, soleOf } from './shape';

const STEEPEST = 1; // rise per px; a steeper reading is a wall beside the ball, not the ground under it
const REACHED = 0.1; // px short of the support line that still counts as standing on it
const NEGLIGIBLE = 0.01; // px² not worth moving
const STANDING = 5; // px/s under which a ball pushes its heap to both sides
const HEAP_SPREAD = 6; // px, the least half width of the heap pushed ahead
const ROLL_LAYER = 4.7; // px of the track behind that sticks to a rolling ball that keeps all it touches
const STEEP_TRACK = 0.15; // rise per px: on anything steeper a groove behind would upset how it rolls back
const ROLLING = 45; // px/s under which nothing sticks, or a ball rocking in place would wear a hole

export function stampBalls(balls: readonly Ball[], scene: Scene, settings: Settings, spill: Spill): void {
  for (const surface of scene.surfaces) surface.field?.ceiling.fill(Infinity);

  const pushed: { ball: Ball; surface: Surface; area: number }[] = [];
  for (const ball of balls) {
    for (const surface of scene.surfaces) {
      if (!surface.active || !isOver(ball, surface)) continue;
      const taken = ball.asleep ? 0 : takeLoose(ball, surface);
      if (taken > 0) {
        // A crumb too small to push stays with the ball: thrown away each time, it would add up.
        const rest = taken - growthOf(ball, taken * settings.pickup, settings);
        const worthPushing = rest > NEGLIGIBLE;
        setBallArea(ball, ball.area + (worthPushing ? taken - rest : taken));
        if (worthPushing) pushed.push({ ball, surface, area: rest });
      }
      limitDepth(ball, surface);
    }
  }
  // Only now that every ball has set its ceiling can the heaps go down without landing inside one.
  for (const heap of pushed) pushAhead(heap.ball, heap.surface, heap.area, spill);
}

/**
 * A rolling ball also picks up a thin layer of the track it has just left. Taken from behind, so that the snow under
 * it stays as it is and it cannot dig itself in.
 */
export function rollUp(balls: readonly Ball[], scene: Scene, settings: Settings): void {
  for (const ball of balls) {
    if (ball.asleep || ball.held || ball.level !== 1 || Math.abs(ball.vx) < ROLLING) continue;
    const travelled = Math.abs(ball.x - ball.previousX);
    if (Math.abs(ball.y - ball.previousY) > STEEP_TRACK * travelled) continue;
    const surface = scene.surfaces.find((candidate) => candidate.id === ball.support);
    if (!surface?.field) continue;
    const behind = columnAt(surface, ball.x - Math.sign(ball.vx) * (ball.radius + CELL));
    if (behind < 0) continue;
    const layer = (ROLL_LAYER * settings.pickup * travelled) / CELL;
    const depth = surface.field.depth[behind]!;
    const gained = growthOf(ball, Math.min(depth, layer) * CELL, settings);
    if (gained <= NEGLIGIBLE) continue;
    const top = columnTop(surface, behind);
    // Unlike snow run into, this is carried along by the ball's own skin, so it does not brake it.
    const { vx, vy, spin } = ball;
    setBallArea(ball, ball.area + takeAbove(surface, behind, top + gained / CELL));
    Object.assign(ball, { vx, vy, spin });
  }
}

/** Whether the ball is in the space above this surface where its snow lies. */
function isOver(ball: Ball, surface: Surface): boolean {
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
    const top = bare - field.depth[column]!;
    const firm = field.firm[column]!;
    const pressing = patch !== null && Math.abs(x - patch.x) <= patch.halfWidth;

    if (pressing) {
      // Pressed to the line that already holds the ball, or less: pressing never lowers it, so no digging down.
      const line = top + Math.min(field.depth[column]! - firm, sinkOf(ball.radius));
      const bottom = patch.y + patch.slope * (x - patch.x);
      const reached = bottom >= line - REACHED;
      // Otherwise the ball is still on its way into the snow, unless it already stands here: then this is a
      // hollow under it, which is pressed as it is, or the track would be left full of holes.
      if (!reached && !standing) continue;
      const cut = reached ? line : Math.max(bottom, top);
      if (top < cut) area += takeAbove(surface, column, cut);
      field.firm[column] = field.depth[column]!;
    } else {
      // A free ball only takes loose snow, and leaves the band it can still press into: cut any lower, the snow
      // line would drop away under it. A held one is driven by the hand and scrapes everything.
      let cut = outlineY(ball, across);
      if (!ball.held) cut = Math.min(cut - sinkOf(ball.radius), bare - firm);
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
    const limit = Math.max(0, room, field.firm[column]!);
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
  const field = surface.field!;
  return clamp(Math.floor((x - surface.x - field.start) / CELL), 0, field.columns - 1);
}

/** What the ball did not keep lands as a loose heap ahead of it, or falls over the edge. */
function pushAhead(ball: Ball, surface: Surface, area: number, spill: Spill): void {
  const direction = Math.abs(ball.vx) > STANDING ? Math.sign(ball.vx) : 0;
  const sides = direction === 0 ? [-1, 1] : [direction];
  for (const side of sides) {
    const share = area / sides.length;
    // As broad as the ball that pushes it, or a heap pushed slowly stands up as a nub.
    const spread = Math.max(HEAP_SPREAD, ball.held ? ball.radius : 0, Math.sqrt(2 * share));
    const x = ball.x + side * (ball.radius + spread);
    const refused = addSnow(surface, x, share, spread);
    if (refused <= 0) continue;
    const top = topAt(surface, x);
    spill(x, top === Infinity ? ball.y : top - 1, refused, ball.vx);
  }
}
