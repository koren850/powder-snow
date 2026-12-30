/**
 * Snow that gives way (architecture, section 4.12). Where a free ball would be inside compactable snow, the snow is
 * packed down under it instead: the same amount then stands lower. The snow resists the more the further it has
 * been packed, so a ball is braked over the depth of its crater and never thrown back.
 */
import { CELL, GRAVITY, type Ball, type Scene, type Settings, type SnowField, type Surface } from '../model';
import { supportAt } from '../snow/around-balls';
import { columnTop, columnX, firstColumn, lastColumn, markChanged, nearestColumn, trim } from '../snow/field';
import type { Debris } from './burst';
import { hardnessOf, raisePuff, throwOut } from './rim';
import { soleOf } from './shape';
import { bearingAt, bedOf, type Bed } from './snow-contacts';
import { isOver } from './under-ball';

// How deep a ball lying still sinks where `compaction` is 1, px: SINK + SINK_PER_RADIUS * radius. Chosen so that a 14 px ball, about 20 cm
// across at 150 px to the metre, dents fresh snow by a couple of centimetres.
const SINK = 0.7;
const SINK_PER_RADIUS = 0.06;
// Deceleration, in gravities, that packed snow offers at most. Beyond its depth at rest the resistance grows with the
// square, as snow grows harder the denser it gets; the limit lets a really fast ball reach what is under the snow.
const HARDEST = 40;
const ROLLING_RESISTANCE = 0.25; // of the weight per radius of sink: what packing a track costs a rolling ball
const DEEPEST = 1.6; // of its radius: the most a ball can pack a column by
const LANDING = 60; // px/s of fall from which a ball is landing; below it, the little hops of rolling, it is lying
const SETTLING = 24; // px/s at which a lying ball's weight presses it down to its depth at rest
const AHEAD = 300; // px²/s: a column this far ahead of a ball this fast is being rolled into
const ROLLER = 0.6; // of its radius ahead of its middle that a rolling ball levels
const OVERLAP = 0.3; // px; the contacts allow this much, and packing it would let a lying ball dig for ever
const GRIP = 0.6; // sideways speed lost per unit of fall stopped, the friction of snow on snow
const WALL = 0.2; // of its radius above the centre: snow higher than that is beside the ball, not under it
// px beyond the outline, so that the packed snow does not stop the ball it gave way to. A falling ball also gets a step
// of its own fall, so that the walls of the crater do not kick it sideways while it is still sinking.
const PRESSED_IN = 0.25;
// The crater is that of a ball this much wider, touching the same lowest point: snow gives way beside a ball too, and a
// crater that fitted it exactly would pinch it between two columns and kick it sideways.
const PLAY = 0.2; // of its radius
const MOST_AHEAD = 1.5; // px of its own fall that a falling ball packs beyond the next substep, at most
const THROWN = 0.75; // of what the hardest landing displaces: it is thrown out of the crater instead of packed

/** Packs the snow under every free ball, where it compacts at all. */
export function crushSnow(
  balls: readonly Ball[],
  scene: Scene,
  settings: Settings,
  debris: Debris,
  random: () => number,
  h: number,
): void {
  if (settings.compaction <= 0) return;
  for (const ball of balls) {
    if (ball.asleep || ball.held) continue;
    for (const surface of scene.surfaces) {
      if (surface.active && surface.field && surface.field.yields > 0 && isOver(ball, surface)) {
        crush(ball, surface, settings, debris, random, h);
      }
    }
  }
}

function crush(
  ball: Ball,
  surface: Surface,
  settings: Settings,
  debris: Debris,
  random: () => number,
  h: number,
): void {
  const field = surface.field!;
  const x = ball.x + ball.vx * h;
  const first = firstColumn(surface, x - ball.radius);
  const last = lastColumn(surface, x + ball.radius);
  const falling = Math.max(0, ball.vy);
  const aim = aimOf(ball, surface, settings, h);
  const dropAt = (column: number) =>
    Math.min(penetration(ball, surface, column, x, aim), squeezable(ball, field, column));
  let met = false;
  for (let column = first; column <= last && !met; column++) met = dropAt(column) > 0;
  if (!met) return;

  // Once, as a fast ball first meets snow that nothing has packed yet. Past the end of an element there is no floor.
  if (aim.sunk === 0)
    raisePuff(ball, Math.min(aim.floor, ball.y + ball.radius), falling, settings.spray, debris, random);
  brake(ball, aim, h);
  if (!aim.lying) aim.y = nextY(ball, h);
  const share = THROWN * hardnessOf(falling);
  let thrown = 0;
  let pressed = 0;
  for (let column = first; column <= last; column++) {
    const drop = dropAt(column);
    if (drop <= 0) continue;
    const out = Math.min(drop * share, lightSnow(field, column));
    field.depth[column]! -= out;
    thrown += out * CELL;
    // Pressing this much light snow lowers the column by what is left of the drop. What was dense goes firm with it.
    const down = drop - out;
    const set = Math.max(field.firm[column]!, field.packed[column]!);
    field.firm[column] = Math.min(field.depth[column]!, set + down / field.yields);
    field.packed[column] = Math.min(field.depth[column]!, field.packed[column]! + down / field.give);
    trim(field, column);
    pressed = Math.max(pressed, drop);
  }
  if (pressed <= 0) return;
  markChanged(field);
  drag(ball, surface, settings, h);
  if (thrown > 0) throwOut(ball, surface, thrown, falling, settings.spray, debris, random);
}

/** What the snow under a ball is to be packed to in this substep. */
interface Aim {
  y: number; // where the ball's middle is taken to be
  margin: number; // px packed beyond the underside
  least: number; // px of overlap left alone
  lying: boolean; // the ball is not falling: its weight alone presses
  sunk: number; // how far the snow under it is packed, as a share of the depth a lying ball sinks to
  floor: number; // world y of the snow under its middle
  bed: Bed;
}

/** How far a ball lying still packs the snow under it, px: the further, the softer the snow. */
function restingDepth(ball: Ball, surface: Surface): number {
  return 2 * surface.field!.yields * (SINK + SINK_PER_RADIUS * ball.radius);
}

/** A falling ball presses ahead of itself; a lying one settles to its depth and then only packs what it rolls into. */
function aimOf(ball: Ball, surface: Surface, settings: Settings, h: number): Aim {
  const sunk = packedUnder(ball, surface) / restingDepth(ball, surface);
  const floor = supportAt(surface, nearestColumn(surface, ball.x), 0);
  const lying = ball.vy <= LANDING * settings.gravity;
  const bed = bedOf(ball);
  if (!lying) return { y: nextY(ball, h), margin: PRESSED_IN, least: 0, lying, sunk, floor, bed };
  const settling = sunk < 1;
  return {
    y: ball.y + (settling ? SETTLING * h : 0),
    margin: 0,
    least: settling ? 0 : OVERLAP,
    lying,
    sunk,
    floor,
    bed,
  };
}

/** Where the ball's middle is about to be, and a step of its fall beyond. */
function nextY(ball: Ball, h: number): number {
  const step = Math.max(0, ball.vy) * h;
  return ball.y + step + Math.min(MOST_AHEAD, step);
}

/** How far the underside of the ball is inside this column's snow, and is to be packed. */
function penetration(ball: Ball, surface: Surface, column: number, x: number, aim: Aim): number {
  const across = columnX(surface, column) - x;
  if (Math.abs(across) >= ball.radius) return 0;
  const top = columnTop(surface, column);
  // A bank standing high beside the ball is a wall: the contacts deal with that.
  if (top < aim.y - WALL * ball.radius) return 0;
  const wide = ball.radius * (1 + PLAY);
  const bowl = Math.sqrt(wide ** 2 - across ** 2) - (wide - ball.radius);
  const overlap = aim.y + Math.min(bowl, soleOf(ball)) - top;
  // A moving ball rolls what is just ahead down level with what it is on, as a roller does: left in the shape of the
  // ball, that snow would be a ramp it has to climb for ever. `drag` takes what this costs.
  const rise = aim.floor - top;
  const ahead = across * ball.vx > AHEAD && Math.abs(across) < ROLLER * ball.radius;
  if (aim.lying && ahead && rise > 0 && rise <= restingDepth(ball, surface)) return rise;
  if (overlap <= aim.least) return 0;
  // Loose snow higher than that is a bank, which a ball ploughs through (footprint.ts): packed to its shape, it
  // would be a firm ramp that throws the ball back.
  if (aim.lying && bearingAt(ball, aim.bed, surface, column) > top) return 0;
  return overlap + aim.margin;
}

/** The snow of a column that is neither pressed nor dense yet. */
function lightSnow(field: SnowField, column: number): number {
  return field.depth[column]! - Math.max(field.firm[column]!, field.packed[column]!);
}

/** How far pressing has lowered a column, px. Snow that is only dense from being pushed about does not count. */
function pressedDent(field: SnowField, column: number): number {
  return Math.min(field.firm[column]!, field.packed[column]!) * field.give;
}

/** How far this column can still be lowered by packing, px. */
function squeezable(ball: Ball, field: SnowField, column: number): number {
  return Math.min(lightSnow(field, column) * field.yields, DEEPEST * ball.radius - pressedDent(field, column));
}

/**
 * The snow under the middle pushes back, the harder the further it is packed; it never pushes a ball upwards. A lying
 * ball is left to the contacts, so that it presses on them and feels friction.
 */
function brake(ball: Ball, aim: Aim, h: number): void {
  if (aim.lying) return;
  const speed = Math.max(0, ball.vy - GRAVITY * Math.min(HARDEST, aim.sunk * aim.sunk) * h);
  // A landing in loose snow grips: sideways speed goes as the fall is stopped, so the ball does not skid up its crater.
  ball.vx -= Math.sign(ball.vx) * Math.min(Math.abs(ball.vx), GRIP * (ball.vy - speed));
  ball.vy = speed;
}

/** How far the snow under the middle of the ball has been lowered by packing, px. */
function packedUnder(ball: Ball, surface: Surface): number {
  const field = surface.field!;
  return pressedDent(field, nearestColumn(surface, ball.x));
}

/** Packing the snow ahead costs a rolling ball speed. */
function drag(ball: Ball, surface: Surface, settings: Settings, h: number): void {
  const sunk = packedUnder(ball, surface) / ball.radius;
  const loss = ROLLING_RESISTANCE * sunk * GRAVITY * settings.gravity * settings.rollingDrag * h;
  ball.vx -= Math.sign(ball.vx) * Math.min(Math.abs(ball.vx), loss);
}
