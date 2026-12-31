/**
 * Balls taking the snow inside them (architecture, section 4.4). What a ball stands on becomes pressed, so it cannot
 * dig itself down; the rest of what it covers stays as it was, so it never has to climb what it has just cut.
 */
import { areaForRadius, heightOf } from '../geometry';
import { clamp } from '../math';
import { CELL, type Ball, type Grip, type Scene, type Settings, type Spill, type Surface } from '../model';
import { cutAbove, takeAbove } from '../snow/add-and-take';
import { amountBelow, isCovered } from '../snow/around-balls';
import { columnTop, columnX, firmHeight, nearestColumn } from '../snow/field';
import { fitCeiling } from './ceilings';
import { canCarry, layAside, type Pushed } from './pushed-snow';
import { leftUnder, pressDown, stickingShare } from './ride';
import { growInPlace, growthOf } from './ball';
import { isDragged, LANDING_SPEED, outlineY, ROLLING, SHOVED, sinkOf, soleOf } from './shape';
import { bearingAt, bedOf, type Bed } from './snow-contacts';
import { columnsUnder, isOver, reachesSnow } from './under-ball';

const STEEPEST = 1; // rise per px; a steeper reading is a wall beside the ball, not the ground under it
const REACHED = 0.1; // px short of the support line that still counts as standing on it
// Px² that a ball pushes aside at once. Less stays with it: pushed off the end of an element speck by speck, snow that
// creeps against a ball lying there would fall as a stream of hundreds of crumbs too small to see.
const WORTH_PUSHING = 0.1;
// How much of the snow over a ball it can take in: as it moves, that in its way and half as much again, which falls in
// from above; at rest, what trickles down. The rest stays lying over it, so that no shaft opens in deep snow.
const SWEPT = 1.5; // of the ball's width times its way
const PULLED_THROUGH = 60; // px of snow that even a small ball clears on its way, as deep as the settings ever lay it
const TRICKLE = 400; // px²/s, into the hand
// The work of packing loose snow, (px/s)² per share of the ball's own snow that it ploughs into. Chosen so that a ball
// let go at 200 px/s, a calm hand, ploughs on for about its own radius; no measurement was found.
const PACKING_WORK = 100_000;
const MASS_PER_AREA = 1.5; // a ball's mass is the cube of its radius, so a share of snow weighs this much more
// The pick-up from which a rolling ball keeps all it presses; below it the share falls evenly to nothing. 0.75 is the
// default, so that by default nothing is left lying in a rolling ball's way.
const KEEPS_ALL = 0.75;

/** What one ball takes out of one surface, px². */
interface Taken {
  area: number;
  ploughed: number; // the part of it that stood in the ball's way
  rolledOver: number; // the share of the snow in its way that a held ball has pressed under it instead
}

const NOTHING: Taken = { area: 0, ploughed: 0, rolledOver: 0 };

/** `lowestFirst` are the same balls as `balls`, about in that order; `h` is the time since the last call, s. */
export function stampBalls(
  balls: readonly Ball[],
  lowestFirst: readonly Ball[],
  scene: Scene,
  settings: Settings,
  spill: Spill,
  h: number,
  grip: Grip | null,
): void {
  const pushed: Pushed[] = [];
  for (const ball of balls) {
    if (ball.asleep) continue;
    for (const surface of scene.surfaces) {
      if (!surface.active || !isOver(ball, surface)) continue;
      const aside = takeUp(ball, surface, settings, h);
      if (aside) pushed.push(aside);
    }
  }
  for (const surface of scene.surfaces) {
    if (surface.field) fitCeiling(surface, lowestFirst);
  }
  // Only now that every ball has set its ceiling can the heaps go down without landing inside one.
  for (const aside of pushed) layAside(aside, grip, settings, spill);
}

/** The ball takes the snow inside it and keeps what sticks. Returns the rest, if it is enough to push aside. */
function takeUp(ball: Ball, surface: Surface, settings: Settings, h: number): Pushed | null {
  const { area, ploughed, rolledOver } = takeLoose(ball, surface, settings, h);
  if (area <= 0) return null;
  const room = Math.max(0, areaForRadius(settings.maxRadius) - ball.area); // any more and it would burst
  // What a held ball rolls over is already pressed under it, so of the rest the more sticks.
  const kept = ball.held
    ? Math.min(room, (area * stickingShare(ball, settings)) / (1 - rolledOver))
    : growthOf(ball, area * keptShare(ball, ploughed / area, settings), settings);
  const rest = area - kept;
  // What springs back returns part of the work, and what slides runs over most of the snow.
  const work = (1 - settings.bounce) * Math.min(1, settings.friction);
  if (!ball.held) resist(ball, work * ploughed, work * rest);
  // A crumb too small to push stays with the ball: thrown away each time, it would add up.
  const isFull = area > room;
  const worthPushing = rest > (isFull ? 0 : WORTH_PUSHING);
  growInPlace(ball, worthPushing ? area - rest : area);
  if (!worthPushing) return null;
  return { ball, surface, area: rest, ahead: (ball.held || ploughed > area / 2) && canCarry(ball, surface) };
}

/** Loose snow in the way takes speed from a ball: the work of packing it, and the push that sets the `rest` moving. */
function resist(ball: Ball, ploughed: number, rest: number): void {
  if (ploughed <= 0) return;
  const energy = ball.vx ** 2 + ball.vy ** 2;
  if (energy === 0) return;
  const left = Math.sqrt(Math.max(0, 1 - (2 * PACKING_WORK * (ploughed / ball.area)) / energy));
  const kept = left / (1 + (MASS_PER_AREA * Math.min(rest, ploughed)) / ball.area);
  ball.vx *= kept;
  ball.vy *= kept;
  ball.spin *= kept;
}

/** More of what a ball rolls over sticks to it than of what it shoves: a surplus left lying would be a bump. */
function keptShare(ball: Ball, ploughed: number, settings: Settings): number {
  const rolls = !ball.held && ploughed < 0.5 && Math.abs(ball.vx) >= ROLLING;
  return rolls ? Math.min(1, settings.pickup / KEEPS_ALL) : SHOVED * settings.pickup;
}

/** Takes the snow inside the ball that is to give way to it. */
function takeLoose(ball: Ball, surface: Surface, settings: Settings, h: number): Taken {
  if (!reachesSnow(ball, surface)) return NOTHING; // most balls in a storm are in the air
  return ball.held ? scrape(ball, surface, settings, h) : pressAndPlough(ball, surface, h);
}

/** A held ball is driven by the hand and takes everything in its way, but for what it presses under it on the ground. */
function scrape(ball: Ball, surface: Surface, settings: Settings, h: number): Taken {
  const field = surface.field!;
  const dragged = isDragged(ball);
  const pressing = leftUnder(ball, surface, settings);
  let area = 0;
  let share = -1; // worked out once something is found to take
  const [first, last] = columnsUnder(ball, surface);
  for (let column = first; column <= last; column++) {
    const across = columnX(surface, column) - ball.x;
    if (Math.abs(across) >= ball.radius) continue;
    if (!dragged && isCovered(field, column)) continue; // snow that lies on the ball is not in it
    const cut = outlineY(ball, across);
    let top = columnTop(surface, column);
    if (top >= cut) continue;
    if (share < 0) share = shareTaken(ball, surface, h);
    if (pressing > 0) {
      pressDown(surface, column, share * pressing * (cut - top));
      top = columnTop(surface, column);
      if (top >= cut || pressing === 1) continue;
    }
    area += cutAbove(surface, column, top + share * (cut - top));
  }
  return { area, ploughed: 0, rolledOver: pressing };
}

/** A free ball presses what it stands on, and ploughs what stands in its way. */
function pressAndPlough(ball: Ball, surface: Surface, h: number): Taken {
  const field = surface.field!;
  const taken: Taken = { area: 0, ploughed: 0, rolledOver: 0 };
  const sink = sinkOf(ball.radius);
  const bed = bedOf(ball);
  // Where snow compacts, the ball packs what is under it instead (physics/crush.ts), and only ploughs.
  const packs = field.yields > 0;
  const patch = packs ? null : footing(ball, bed, surface);
  let share = -1; // worked out once something is found to take
  const [first, last] = columnsUnder(ball, surface);
  for (let column = first; column <= last; column++) {
    const x = columnX(surface, column);
    const across = x - ball.x;
    if (Math.abs(across) >= ball.radius) continue;
    if (isCovered(field, column)) continue; // snow that lies on the ball is not in it
    const top = columnTop(surface, column);
    // Only loose snow, and not the band that the ball can still press into: cut any lower, the snow line would drop
    // away under it.
    const cut = Math.min(outlineY(ball, across) - sink, surface.y + field.base[column]! - firmHeight(field, column));
    const inPatch = patch !== null && Math.abs(x - patch.x) <= patch.halfWidth;
    if (!inPatch && top >= cut) continue;

    const line = top + Math.min(heightOf(field, column) - firmHeight(field, column), sink);
    // Snow standing higher than the ball can climb is a bank: it gives way to the ball, and does not carry it.
    const isBank = bearingAt(ball, bed, surface, column) > (packs ? top : line);
    if (inPatch && !isBank) {
      taken.area += press(ball, surface, column, line, patch.y + patch.slope * (x - patch.x));
    } else if ((!packs || isBank) && top < cut) {
      if (share < 0) share = shareTaken(ball, surface, h);
      const area = cutAbove(surface, column, top + share * (cut - top));
      taken.area += area;
      if (isBank) taken.ploughed += area;
    }
  }
  return taken;
}

/**
 * Presses a column that the ball stands on. World y `line` is where its snow holds a ball, and `bottom` that of the ball
 * there. Pressed to the line that already holds the ball, or less: pressing never lowers it, so no digging down.
 * Returns the area taken.
 */
function press(ball: Ball, surface: Surface, column: number, line: number, bottom: number): number {
  const field = surface.field!;
  const top = columnTop(surface, column);
  // One coming down hard is still to be stopped there, or to knock a hollow, which pressed snow would not give it.
  const reached = bottom >= line - (ball.vy > LANDING_SPEED ? 0 : REACHED);
  // Otherwise the ball is still on its way into the snow, unless it already stands here: then this is a hollow under
  // it, which is pressed as it is, or the track would be left full of holes.
  const standing = ball.support === surface.id && ball.level === 1;
  if (!reached && !standing) return 0;
  const pressed = reached ? line : Math.max(bottom, top);
  const taken = top < pressed ? takeAbove(surface, column, pressed) : 0;
  // Nor may pressing raise it under a rolling ball: the columns just ahead would become a ramp that throws it into the
  // air. Under one at rest all is pressed, or the wind would blow its footing away and keep waking it.
  const bare = surface.y + field.base[column]!;
  const below = Math.abs(ball.vx) >= ROLLING ? amountBelow(field, column, bare - line) : field.depth[column]!;
  field.firm[column] = Math.min(below, field.depth[column]!);
  return taken;
}

/** The share of the snow over the ball that it can take in now: all of it, unless the snow is deep. */
function shareTaken(ball: Ball, surface: Surface, h: number): number {
  const height = Math.max(PULLED_THROUGH, SWEPT * 2 * ball.radius);
  const most = height * Math.hypot(ball.vx, ball.vy) * h + (ball.held ? TRICKLE * h : 0);
  const [first, last] = columnsUnder(ball, surface);
  let inside = 0;
  for (let column = first; column <= last; column++) {
    const across = columnX(surface, column) - ball.x;
    if (Math.abs(across) >= ball.radius) continue;
    inside += Math.max(0, outlineY(ball, across) - columnTop(surface, column)) * CELL;
  }
  return inside > most ? most / inside : 1;
}

/** The flat patch a resting ball presses: where it is, which way it slopes and how wide it is. */
function footing(ball: Ball, bed: Bed, surface: Surface): { x: number; y: number; slope: number; halfWidth: number } {
  const sink = sinkOf(ball.radius);
  const sole = soleOf(ball);
  const reach = ball.radius / 2;
  const left = bearingAt(ball, bed, surface, nearestColumn(surface, ball.x - reach));
  const right = bearingAt(ball, bed, surface, nearestColumn(surface, ball.x + reach));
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
