/**
 * Balls taking the snow inside them (architecture, section 4.4). What a ball stands on becomes pressed, so it cannot
 * dig itself down; the rest of what it covers stays as it was, so it never has to climb what it has just cut.
 */
import { areaForRadius, heightOf, lyingOn } from '../geometry';
import { clamp } from '../math';
import { CELL, STEP, type Ball, type Grip, type Scene, type Settings, type Spill, type Surface } from '../model';
import {
  addSnow,
  amountBelow,
  columnTop,
  columnX,
  cutAbove,
  firmHeight,
  heightsOf,
  heightUnder,
  isCovered,
  markChanged,
  restingX,
  standsAbove,
  takeAbove,
  topAt,
} from '../snow/field';
import { pourBank } from '../snow/heap';
import { bankHeight, spillOverEnd } from '../snow/plough';
import {
  appetiteOf,
  byHeight,
  growthOf,
  LANDING_SPEED,
  outlineY,
  setBallArea,
  sinkOf,
  soleOf,
  type SettledBall,
} from './shape';
import { bearingAt, bedOf, type Bed } from './snow-contacts';

const STEEPEST = 1; // rise per px; a steeper reading is a wall beside the ball, not the ground under it
const REACHED = 0.1; // px short of the support line that still counts as standing on it
const NEGLIGIBLE = 0.01; // px² not worth moving
// Px² that a ball pushes aside at once. Less stays with it: pushed off the end of an element speck by speck, snow that
// creeps against a ball lying there would fall as a stream of hundreds of crumbs too small to see.
const WORTH_PUSHING = 0.1;
const STANDING = 5; // px/s under which a ball pushes its heap to both sides
const BANK_ON_BALL = 0.25; // of a held ball's radius, which its bank stands higher than the pointer's
// Rise per px of that bank under the ball's front, about the slope at which loose snow lies.
const AGAINST_BALL = 1;
const BANK_CROWN = 2; // and is steeper for its length, as so broad a face holds it up
const RIDE_AHEAD = 0.5; // radii before its middle, and
const RIDE_WIDTH = 0.8; // radii each way: the snow that decides how high a held ball rolls
const BANK_FROM = 0.7; // of a held ball's radius ahead of its middle, where its bank begins, under its front
// How much of the snow over a ball it can take in: as it moves, that in its way and half as much again, which falls in
// from above; at rest, what trickles down. The rest stays lying over it, so that no shaft opens in deep snow.
const SWEPT = 1.5; // of the ball's width times its way
const PULLED_THROUGH = 60; // px of snow that even a small ball clears on its way, as deep as the settings ever lay it
const TRICKLE = 400; // px²/s, into the hand
// A ball drives a bank no taller than this, measured from its underside. Any more passes over it and stays behind.
const TALLEST_BANK = 90; // px, about three times the radius of a full-grown ball
// The work of packing loose snow, (px/s)² per share of the ball's own snow that it ploughs into. Chosen so that a ball
// let go at 200 px/s, a calm hand, ploughs on for about its own radius; no measurement was found.
const PACKING_WORK = 100_000;
const MASS_PER_AREA = 1.5; // a ball's mass is the cube of its radius, so a share of snow weighs this much more
const HEAP_AHEAD = 2; // radii, the half width of the heap before a ball: broad, as it slides on ahead of it
const SHELL = 0.01; // px that a ball is thick at least, where snow passes over its very edge
const HEAP_SPREAD = 6; // px, the least half width of the heap pushed ahead
const ROLL_LAYER = 4.7; // px of snow that sticks to a rolling ball that keeps all it touches
const DIGS_IN = 0.15; // s in which a ball that starts to roll comes to peel all of that layer
const STEEP_CLIMB = 0.15; // rise per px: climbing anything steeper, a ball leaves its track alone
const ROLLING = 45; // px/s from which a full layer sticks; slower, ever less, or a ball rocking in place would wear a hole
// The pick-up from which a rolling ball keeps all it presses; below it the share falls evenly to nothing. 0.75 is the
// default, so that by default nothing is left lying in a rolling ball's way.
const KEEPS_ALL = 0.75;
// Of the pick-up, what a ball that is shoved through snow keeps, as snow slides back into its way: fitted to the
// measured ball from 200 px through 14 px of snow, and to the heap it leaves.
const SHOVED = 0.9;

/** What one ball takes out of one surface, px². */
interface Taken {
  area: number;
  ploughed: number; // the part of it that stood in the ball's way
}

/** `lowestFirst` are the same balls as `balls`, about in that order; `h` is the time since the last call, s. */
export function stampBalls(
  balls: readonly Ball[],
  lowestFirst: readonly Ball[],
  scene: Scene,
  settings: Settings,
  spill: Spill,
  h: number,
  grip: Grip | null = null,
): void {
  const pushed: { ball: Ball; surface: Surface; area: number; ahead: boolean }[] = [];
  for (const ball of balls) {
    if (ball.asleep) continue;
    for (const surface of scene.surfaces) {
      if (!surface.active || !isOver(ball, surface)) continue;
      const { area, ploughed } = takeLoose(ball, surface, settings, h);
      if (area <= 0) continue;
      // A crumb too small to push stays with the ball: thrown away each time, it would add up.
      const room = Math.max(0, areaForRadius(settings.maxRadius) - ball.area); // any more and it would burst
      // Of what a held ball rolls over, all that it has no use for is already pressed under it.
      const kept = ridesOn(ball, surface)
        ? Math.min(room, area)
        : growthOf(ball, area * keptShare(ball, ploughed / area, settings), settings);
      const rest = area - kept;
      const isFull = area > room;
      const worthPushing = rest > (isFull ? 0 : WORTH_PUSHING);
      if (!ball.held) resist(ball, ploughed, rest);
      gather(ball, worthPushing ? area - rest : area);
      const ahead = (ball.held || ploughed > area / 2) && canCarry(ball, surface);
      if (worthPushing) pushed.push({ ball, surface, area: rest, ahead });
    }
  }
  for (const surface of scene.surfaces) {
    if (surface.field) fitCeiling(surface, lowestFirst);
  }
  // Only now that every ball has set its ceiling can the heaps go down without landing inside one.
  for (const { ball, surface, area, ahead } of pushed) {
    const shoves = ahead && grip?.ball === ball && surface.kind !== 'ground' && Math.abs(ball.vx) > STANDING;
    if (shoves) shoveAhead(grip, surface, area, settings, spill);
    else pushAhead(ball, surface, area, ahead, settings.steepness, spill);
  }
}

/** Whether the bank before the ball can still grow. */
function canCarry(ball: Ball, surface: Surface): boolean {
  const front = columnUnder(surface, ball.x + Math.sign(ball.vx) * (ball.radius + CELL));
  return columnTop(surface, front) > ball.y + ball.radius - TALLEST_BANK;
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

/**
 * A rolling ball peels a thin layer off the snow, pressed or not, just where its front comes down on it, and so runs in
 * the groove that it leaves. The snow was at rest, so the ball slows as it takes it up.
 */
export function rollUp(balls: readonly Ball[], scene: Scene, settings: Settings): void {
  for (const ball of balls as readonly SettledBall[]) {
    // The groove deepens no faster than the ball can come down into it, or it would find itself in the air.
    ball.peeling = Math.min(peelingOf(ball), ball.peeling + STEP / DIGS_IN);
    const surface = ball.peeling > 0 && scene.surfaces.find((candidate) => candidate.id === ball.support);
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
    gather(ball, cutAbove(surface, column, columnTop(surface, column) + cut));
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

/** Takes the loose snow inside the ball. A free ball presses what it stands on and ploughs what stands in its way. */
function takeLoose(ball: Ball, surface: Surface, settings: Settings, h: number): Taken {
  const field = surface.field!;
  const taken: Taken = { area: 0, ploughed: 0 };
  if (!reachesSnow(ball, surface)) return taken; // most balls in a storm are in the air
  const standing = ball.support === surface.id && ball.level === 1;
  const sink = sinkOf(ball.radius);
  // Where snow compacts, a free ball packs what is under it instead (physics/crush.ts), and only ploughs.
  const packs = field.yields > 0 && !ball.held;
  const bed = bedOf(ball);
  const patch = ball.held || packs ? null : footing(ball, bed, surface);
  const dragged = isDragged(ball);
  const pressing = ridesOn(ball, surface) ? leftUnder(ball, settings) : 0;
  let share = -1; // worked out once something is found to take
  const [first, last] = columnsUnder(ball, surface);
  for (let column = first; column <= last; column++) {
    const x = columnX(surface, column);
    const across = x - ball.x;
    if (Math.abs(across) >= ball.radius) continue;
    // Snow that lies on the ball is not in it.
    if (!dragged && isCovered(field, column)) continue;
    const bare = surface.y + field.base[column]!;
    let top = columnTop(surface, column);
    const inPatch = patch !== null && Math.abs(x - patch.x) <= patch.halfWidth;
    // A free ball only takes loose snow, and leaves the band it can still press into: cut any lower, the snow line
    // would drop away under it. A held one is driven by the hand and scrapes everything.
    let cut = outlineY(ball, across);
    if (!ball.held) cut = Math.min(cut - sink, bare - firmHeight(field, column));
    if (!inPatch && top >= cut) continue;
    if (pressing > 0 && top < cut) {
      if (share < 0) share = shareTaken(ball, surface, h);
      pressDown(surface, column, share * pressing * (cut - top));
      top = columnTop(surface, column);
      if (top >= cut || pressing === 1) continue;
    }
    const firm = field.firm[column]!;
    const loose = heightOf(field, column) - firmHeight(field, column);
    const line = top + Math.min(loose, sink);
    const yields = !ball.held && bearingAt(ball, bed, surface, column) > (packs ? top : line);

    if (inPatch && !yields) {
      // Pressed to the line that already holds the ball, or less: pressing never lowers it, so no digging down.
      const bottom = patch.y + patch.slope * (x - patch.x);
      // One coming down hard is still to be stopped there, or to knock a hollow, which pressed snow would not give it.
      const reached = bottom >= line - (ball.vy > LANDING_SPEED ? 0 : REACHED);
      // Otherwise the ball is still on its way into the snow, unless it already stands here: then this is a
      // hollow under it, which is pressed as it is, or the track would be left full of holes.
      if (!reached && !standing) continue;
      const pressed = reached ? line : Math.max(bottom, top);
      if (top < pressed) taken.area += takeAbove(surface, column, pressed);
      // Nor may pressing raise it under a rolling ball: the columns just ahead would become a ramp that throws it into
      // the air. Under one at rest all is pressed, or the wind would blow its footing away and keep waking it.
      const below = Math.abs(ball.vx) >= ROLLING ? amountBelow(field, column, bare - line) : field.depth[column]!;
      field.firm[column] = Math.min(below, field.depth[column]!);
    } else if (!packs || yields) {
      if (top >= cut) continue;
      if (share < 0) share = shareTaken(ball, surface, h);
      const area = takeAbove(surface, column, top + share * (cut - top));
      taken.area += area;
      if (yields) taken.ploughed += area;
      field.firm[column] = Math.min(firm, field.depth[column]!);
    }
  }
  return taken;
}

/** Whether a held ball rolls over the snow it has no room for. On an element that goes over the end instead. */
function ridesOn(ball: Ball, surface: Surface): boolean {
  return ball.held && surface.kind === 'ground';
}

/** The share of the snow in its way that a held ball rolls over instead of taking it up. */
function leftUnder(ball: Ball, settings: Settings): number {
  return clamp(1 - SHOVED * settings.pickup * appetiteOf(ball, settings), 0, 1);
}

/**
 * How high above the bare surface a held ball rolls. What does not stick to it is pressed under it, and it has to
 * roll over that. The fuller it is, the more that is: only so does a big ball leave a track, and not bulldoze the page
 * bare with a dune before it.
 */
export function rideHeight(ball: Ball, surface: Surface, settings: Settings): number {
  const left = ridesOn(ball, surface) ? leftUnder(ball, settings) : 0;
  if (left === 0) return 0;
  const field = surface.field!;
  const direction = Math.abs(ball.vx) > STANDING ? Math.sign(ball.vx) : 0;
  const middle = ball.x + direction * RIDE_AHEAD * ball.radius;
  const first = columnUnder(surface, middle - RIDE_WIDTH * ball.radius);
  const last = columnUnder(surface, middle + RIDE_WIDTH * ball.radius);
  let depth = 0;
  for (let column = first; column <= last; column++) depth += field.depth[column]!;
  return (left * (1 - field.give) * depth) / (last - first + 1);
}

/** Packs loose snow of a column until its top has come down by `drop` px, or all of it is dense. */
function pressDown(surface: Surface, column: number, drop: number): void {
  const field = surface.field!;
  const loose = field.depth[column]! - field.packed[column]!;
  if (loose <= NEGLIGIBLE || drop <= 0) return;
  field.packed[column]! += Math.min(loose, drop / field.give);
  markChanged(field);
}

/** Whether any snow stands as high as the ball: a diameter below its middle, no slope can bring the two together. */
function reachesSnow(ball: Ball, surface: Surface): boolean {
  return isInSnow(ball, surface, ball.y + 2 * ball.radius);
}

/** Whether the snow from one side of the ball to the other stands higher than world `y` anywhere. */
function isInSnow(ball: Ball, surface: Surface, y: number): boolean {
  return standsAbove(
    surface,
    y,
    columnUnder(surface, ball.x - ball.radius),
    columnUnder(surface, ball.x + ball.radius),
  );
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
  const left = bearingAt(ball, bed, surface, columnUnder(surface, ball.x - reach));
  const right = bearingAt(ball, bed, surface, columnUnder(surface, ball.x + reach));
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

// The ceiling of one field as it was, reused because this runs in every substep.
let lastCeiling = new Float64Array(0);

/**
 * Nothing may pile up inside a ball: snow fills the room under it, and then has to stand higher than the ball to pass
 * over it. The snow on a ball stays there while the ball moves under it.
 */
function fitCeiling(surface: Surface, balls: readonly Ball[]): void {
  const field = surface.field!;
  const { ceiling, roof } = field;
  const inIt = surface.active ? balls.filter((ball) => limits(ball, surface)) : [];
  if (inIt.length === 0) {
    ceiling.fill(Infinity);
    return;
  }
  if (lastCeiling.length < field.columns) lastCeiling = new Float64Array(field.columns);
  lastCeiling.set(ceiling);
  ceiling.fill(Infinity);
  roof.fill(0);
  // The lowest first, so that a stack counts as one thing up to its top.
  for (const ball of inIt.sort(byHeight)) limitDepth(ball, surface);
}

/** A hand that drags a ball takes along all the snow in its way, so none passes over the ball. */
function isDragged(ball: Ball): boolean {
  return ball.held && Math.hypot(ball.vx, ball.vy) > STANDING;
}

/** A ball in the hand, standing on this surface, or anywhere in its snow: one that snow pushes about loses its footing. */
function limits(ball: Ball, surface: Surface): boolean {
  if (!isOver(ball, surface)) return false;
  if (ball.held || ball.support === surface.id) return true;
  return isInSnow(ball, surface, ball.y + ball.radius);
}

function limitDepth(ball: Ball, surface: Surface): void {
  const field = surface.field!;
  const { ceiling, roof } = field;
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
    if (!other) {
      const under = heightUnder(field, column) - lyingOn(field, column, lastCeiling[column]);
      ceiling[column] = Math.max(0, under, bare - (ball.y + Math.min(half, sole)));
    }
    // A ball held over another one leaves a gap for snow to fall into.
    if (covers && (!other || !ball.held)) roof[column] = Math.max(roof[column]!, top, ceiling[column]! + SHELL);
  }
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

/** How high the snow of a surface stood as the hand first found it, during this hold. */
function metDepths(surface: Surface, grip: Grip): Float64Array {
  grip.met ??= new Map();
  let depths = grip.met.get(surface.id);
  if (depths?.length !== surface.field!.columns) {
    depths = heightsOf(surface.field!);
    grip.met.set(surface.id, depths);
  }
  return depths;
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
  if (left > 0) spillOverEnd(surface, direction, ball.y, left, spill, Math.abs(ball.vx));
}

/**
 * What the ball did not keep lands as a loose heap, or falls over the edge: ahead of a ball that ploughs, behind one
 * that rolls, out of its way, and to both sides of one that stands or is held still.
 */
function pushAhead(ball: Ball, surface: Surface, area: number, ahead: boolean, steepness: number, spill: Spill): void {
  const direction = Math.abs(ball.vx) > STANDING ? Math.sign(ball.vx) : 0;
  const sides = direction === 0 ? [-1, 1] : [ahead ? direction : -direction];
  for (const side of sides) {
    const share = area / sides.length;
    // As broad as the ball that pushes it, or a heap pushed slowly stands up as a nub.
    const spread = Math.max(HEAP_SPREAD, ahead || ball.held ? HEAP_AHEAD * ball.radius : 0, Math.sqrt(2 * share));
    const x = restingX(surface, ball.x + side * (ball.radius + spread), steepness);
    const refused = addSnow(surface, x, share, spread);
    if (refused <= 0) continue;
    const top = topAt(surface, x);
    spill(x, top === Infinity ? ball.y : top - 1, refused, ball.vx);
  }
}
