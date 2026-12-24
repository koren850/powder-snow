/** What a hard landing throws out of its hollow or crater (architecture, section 4.12). */
import { clamp } from '../math';
import { CELL, type Ball, type Surface } from '../model';
import { addSnow } from '../snow/add-and-take';
import { columnTop, nearestColumn } from '../snow/field';
import { raiseDust } from './air/dust';
import { sprayGrains } from './air/grains';
import type { Debris } from './burst';
import { LANDING_SPEED } from './shape';

const HARDEST_LANDING = 600; // px/s from which a landing leaves all the marks that it can
// How hard a landing has to be for some of what it throws out to leave as crumbs: up to half; the rest heaps into the rim.
const FLIES_FROM = 0.5;
const RIM_SPREAD = 5; // px each way
const RIM_OUT = 8; // px past the edge of the ball
const CLODS = { piece: 7, most: 5, slowest: 0.35, fastest: 1.2 }; // how the flying part breaks up
const CLOD_LIFT = 0.2; // share of the landing speed with which it leaves upwards,
const CLOD_AWAY = 0.25; // and with which it leaves to the side, at most
const PUFFS_FROM = 450; // px/s of landing that raises a puff of powder, a fall of some 7 cm

/** How hard a landing at this speed is: 0 where it leaves no mark, 1 at the hardest. */
export function hardnessOf(speed: number): number {
  return clamp((speed - LANDING_SPEED) / (HARDEST_LANDING - LANDING_SPEED), 0, 1);
}

/** Raises a puff of powder from the snow at world y `floor`, if the ball comes down hard enough. */
export function raisePuff(
  ball: Ball,
  floor: number,
  speed: number,
  spray: number,
  debris: Debris,
  random: () => number,
): void {
  if (speed > PUFFS_FROM) raiseDust(debris.dust, ball.x, floor, ball.radius, 0, -1, speed, spray, random);
}

/** What a landing throws out of the crater: heaped into a rim on both sides, part of it flying when fast. */
export function throwOut(
  ball: Ball,
  surface: Surface,
  area: number,
  speed: number,
  spray: number,
  debris: Debris,
  random: () => number,
): void {
  // With no spray, as for a visitor who asks for less motion, all of it stays in the rim.
  const flying = spray > 0 ? Math.max(0, hardnessOf(speed) - FLIES_FROM) : 0;
  for (const side of [-1, 1]) {
    const x = ball.x + side * (ball.radius + RIM_OUT);
    const up = (area / 2) * flying;
    const heaped = area / 2 - up;
    const refused = addSnow(surface, x, heaped, RIM_SPREAD);
    if (up + refused <= 0) continue;
    // It leaves from the lip of the crater, where the ball meets the snow.
    const lip = ball.x + side * (ball.radius + CELL);
    const y = columnTop(surface, nearestColumn(surface, lip)) - 1;
    const clods = { ...CLODS, lift: speed * CLOD_LIFT };
    sprayGrains(debris.grains, random, lip, y, up + refused, side * speed * CLOD_AWAY, clods);
  }
}
