/**
 * Snow that gives way (architecture, section 4.12). Where a free ball would be inside compactable snow, the snow is
 * packed down under it instead: the same amount then stands lower. The snow resists the more the further it has
 * been packed, so a ball is braked over the depth of its crater and never thrown back.
 */
import { heightOf } from '../geometry';
import { clamp } from '../math';
import { CELL, GRAVITY, type Ball, type Scene, type Settings, type SnowField, type Surface } from '../model';
import { addSnow, columnTop, columnX, firmHeight, markChanged, supportAt, takeAbove, trim } from '../snow/field';
import { raiseDust } from './air/dust';
import { sprayGrains } from './air/grains';
import type { Debris } from './burst';
import { isOver } from './footprint';
import { LANDING_SPEED, soleOf, type SettledBall } from './shape';
import { bearingAt, bedOf, type Bed } from './snow-contacts';
import type { Contact } from './solver';

// How deep a ball lying still sinks, px: SINK + SINK_PER_RADIUS * radius. Chosen so that a 14 px ball, about 20 cm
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
const MOST_AHEAD = 1.5;
// A hard landing throws part of the snow out instead of packing it: none below SLOW px/s, SHARE from FAST on. Of what
// it throws out, up to half leaves as crumbs; the rest heaps into the rim.
const SLOW = 100;
const FAST = 600;
const SHARE = 0.75;
const STRAIGHT_DOWN = -0.9; // a contact this upright holds the ball from below
const RIM_SPREAD = 5; // px each way
const RIM_OUT = 8; // px past the edge of the ball
const CLODS = { piece: 7, most: 5, slowest: 0.35, fastest: 1.2 }; // how the flying part breaks up
const CLOD_LIFT = 0.2; // share of the landing speed with which it leaves upwards
const PUFFS_FROM = 450; // px/s of landing that raises a puff of powder, a fall of some 7 cm
// Where nothing compacts, a landing still knocks a hollow into loose snow, and what was there becomes its rim.
const HOLLOW = 0.35; // of the ball's radius at FAST: a dent to see, that hides no more than the foot of the ball
const THIN = 3; // px of loose snow under the ball with less than which nothing gives way: crumbs on a firm floor
const LEFT_UNDER = 0.5; // of the loose snow stays under the ball
const SINKING = 0.4; // of its speed a ball keeps as it goes down into the hollow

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
  const surface = scene.surfaces.find((candidate) => candidate.id === contact.surfaceId);
  if (!surface?.field || surface.field.yields > 0) return false;
  const under = middleColumn(ball, surface);
  if (heightOf(surface.field, under) - firmHeight(surface.field, under) < THIN) return false;
  const depth = HOLLOW * ball.radius * clamp((closing - LANDING_SPEED) / (FAST - LANDING_SPEED), 0, 1);
  const floor = ball.y + soleOf(ball) + gap;
  const thrown = hollowOut(ball, surface, floor + depth);
  if (thrown <= 0) return false;
  if (closing > PUFFS_FROM) raiseDust(debris.dust, ball.x, floor, ball.radius, 0, -1, closing, settings.spray, random);
  throwOut(ball, surface, thrown, closing, settings.spray, debris, random);
  ball.vy *= SINKING;
  (ball as SettledBall).landed = true;
  return true;
}

/** Cuts loose snow to the round of the ball, down to `bottom`. Returns the area taken. */
function hollowOut(ball: Ball, surface: Surface, bottom: number): number {
  const field = surface.field!;
  const first = Math.max(0, Math.floor((ball.x - ball.radius - surface.x - field.start) / CELL));
  const last = Math.min(field.columns - 1, Math.floor((ball.x + ball.radius - surface.x - field.start) / CELL));
  let taken = 0;
  for (let column = first; column <= last; column++) {
    const across = columnX(surface, column) - ball.x;
    if (Math.abs(across) >= ball.radius) continue;
    const firm = field.firm[column]!;
    const deepest =
      columnTop(surface, column) + (heightOf(field, column) - firmHeight(field, column)) * (1 - LEFT_UNDER);
    const round = bottom - ball.radius + Math.sqrt(ball.radius ** 2 - across ** 2);
    taken += takeAbove(surface, column, Math.min(round, deepest));
    field.firm[column] = Math.min(firm, field.depth[column]!); // takeAbove calls all it leaves firm
  }
  return taken;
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
  const first = Math.max(0, Math.floor((x - ball.radius - surface.x - field.start) / CELL));
  const last = Math.min(field.columns - 1, Math.floor((x + ball.radius - surface.x - field.start) / CELL));
  const falling = Math.max(0, ball.vy);
  const aim = aimOf(ball, surface, settings, h);
  const dropAt = (column: number) =>
    Math.min(penetration(ball, surface, column, x, aim), squeezable(ball, field, column));
  let met = false;
  for (let column = first; column <= last && !met; column++) met = dropAt(column) > 0;
  if (!met) return;

  // Once, as a fast ball first meets snow that nothing has packed yet.
  if (falling > PUFFS_FROM && aim.sunk === 0) {
    raiseDust(debris.dust, ball.x, aim.floor, ball.radius, 0, -1, falling, settings.spray, random);
  }
  brake(ball, aim, h);
  if (!aim.lying) aim.y = nextY(ball, h);
  const share = SHARE * clamp((falling - SLOW) / (FAST - SLOW), 0, 1);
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

/** How far a ball lying still packs the snow under it, px. */
function restingDepth(ball: Ball): number {
  return SINK + SINK_PER_RADIUS * ball.radius;
}

/** A falling ball presses ahead of itself; a lying one settles to its depth and then only packs what it rolls into. */
function aimOf(ball: Ball, surface: Surface, settings: Settings, h: number): Aim {
  const sunk = packedUnder(ball, surface) / restingDepth(ball);
  const floor = supportAt(surface, middleColumn(ball, surface), 0);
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
  if (aim.lying && ahead && rise > 0 && rise <= restingDepth(ball)) return rise;
  if (overlap <= aim.least) return 0;
  // Loose snow higher than that is a bank, which a ball ploughs through (physics/footprint.ts): packed to its shape, it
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

function middleColumn(ball: Ball, surface: Surface): number {
  const field = surface.field!;
  return clamp(Math.floor((ball.x - surface.x - field.start) / CELL), 0, field.columns - 1);
}

/** How far the snow under the middle of the ball has been lowered by packing, px. */
function packedUnder(ball: Ball, surface: Surface): number {
  const field = surface.field!;
  return pressedDent(field, middleColumn(ball, surface));
}

/** Packing the snow ahead costs a rolling ball speed. */
function drag(ball: Ball, surface: Surface, settings: Settings, h: number): void {
  const sunk = packedUnder(ball, surface) / ball.radius;
  const loss = ROLLING_RESISTANCE * sunk * GRAVITY * settings.gravity * settings.rollingDrag * h;
  ball.vx -= Math.sign(ball.vx) * Math.min(Math.abs(ball.vx), loss);
}

/** What a landing throws out of the crater: heaped into a rim on both sides, part of it flying when fast. */
function throwOut(
  ball: Ball,
  surface: Surface,
  area: number,
  speed: number,
  spray: number,
  debris: Debris,
  random: () => number,
): void {
  const field = surface.field!;
  // With no spray, as for a visitor who asks for less motion, all of it stays in the rim.
  const flying = spray > 0 ? clamp((speed - SLOW) / (FAST - SLOW) - 0.5, 0, 0.5) : 0;
  for (const side of [-1, 1]) {
    const x = ball.x + side * (ball.radius + RIM_OUT);
    const up = (area / 2) * flying;
    const heaped = area / 2 - up;
    const refused = addSnow(surface, x, heaped, RIM_SPREAD);
    if (up + refused <= 0) continue;
    // It leaves from the lip of the crater, where the ball meets the snow.
    const lip = ball.x + side * (ball.radius + CELL);
    const column = clamp(Math.floor((lip - surface.x - field.start) / CELL), 0, field.columns - 1);
    const spraying = { ...CLODS, lift: speed * CLOD_LIFT };
    sprayGrains(
      debris.grains,
      random,
      lip,
      columnTop(surface, column) - 1,
      up + refused,
      side * speed * 0.25,
      spraying,
    );
  }
}
