/** Finding room for a new ball or snowman, and putting it there. */
import { areaForRadius, closestOnRounded, MIN_BALL_RADIUS, roundedTop } from '../geometry';
import { clamp } from '../math';
import { HALF_WIDTH, type Ball, type Scene, type Settings, type Surface } from '../model';
import { supportAt } from '../snow/around-balls';
import { columnAt } from '../snow/field';
import type { BallSet } from './balls';
import { createBond } from './bonds';
import type { SettledBall } from './ball';
import { NESTLE, sinkOf } from './shape';
import { surfaceById } from './under-ball';

const SNOWMAN_BOTTOM = 18; // px radius of the lowest ball at size 1
const SNOWMAN_TAPER = 0.75; // each ball's radius as a share of the one below
const SMALLEST_IN_SNOWMAN = 4; // px
const SNOWMAN_FLAT = 0.14; // it arrives already settled, as a loaded base does
const FROZEN_AGE = 1; // s; a built snowman's joints are at full strength
const TRIES = 9; // places to either side that are tried before giving up
const LEVEL = 0.2; // of its radius that the floor may drop over the width of a snowman on it, about 12 degrees,
const STEEP = 0.6; // and of a ball: one put on a gentler slope may roll, but not drop off the end at once
const SIDE_GAP = 4; // px between a ball and the next place tried

export interface Placing {
  scene: Scene;
  balls: BallSet;
  settings: Settings;
  top: number; // px; from here down the page is on screen
}

/** Puts a ball just above whatever is below `x`. Returns it, or null when there is no room. */
export function placeBall(
  place: Placing,
  x: number,
  surfaceId: number | null,
  radius: number,
  vx: number,
  vy: number,
): Ball | null {
  const size = clamp(radius, MIN_BALL_RADIUS, place.settings.maxRadius);
  const spot = findSpot(place, x, surfaceId, size, 2 * size, STEEP);
  if (!spot) return null;
  return place.balls.add(spot.x, spot.floor - size - 1, areaForRadius(size), vx, vy);
}

/** Stands a snowman on whatever is below `x`, already frozen together. Returns its area, or 0 without room. */
export function placeSnowman(place: Placing, x: number, surfaceId: number | null, count: number, size: number): number {
  if (place.settings.maxStack < 2) return 0;
  const total = clamp(Math.round(count), 2, place.settings.maxStack);
  if (total > place.settings.maxBalls) return 0; // its own balls would break as too many
  const radii: number[] = [];
  for (let i = 0; i < total; i++) {
    const radius = SNOWMAN_BOTTOM * size * SNOWMAN_TAPER ** i;
    radii.push(clamp(radius, SMALLEST_IN_SNOWMAN, place.settings.maxRadius));
  }
  const height = radii.reduce((sum, radius) => sum + 2 * radius, 0);
  const spot = findSpot(place, x, surfaceId, radii[0]!, height, LEVEL);
  if (!spot) return 0;

  let below: SettledBall | null = null;
  let area = 0;
  for (const radius of radii) {
    const y: number = below ? below.y - below.radius - radius * (1 - NESTLE) : spot.floor - radius * (1 - SNOWMAN_FLAT);
    const ball = place.balls.add(spot.x, y, areaForRadius(radius));
    area += ball.area;
    if (below) {
      const bond = createBond(ball, below);
      bond.age = FROZEN_AGE;
      place.balls.bonds.push(bond);
    } else ball.flat = ball.flatGoal = SNOWMAN_FLAT;
    ball.support = spot.surface.id;
    below = ball;
  }
  return area;
}

/** The first place at or beside `x` where something `radius` wide and `height` tall can stand, a level one if any is. */
function findSpot(
  place: Placing,
  x: number,
  surfaceId: number | null,
  radius: number,
  height: number,
  level: number,
): { x: number; floor: number; surface: Surface } | null {
  const width = place.scene.width;
  if (width < 2 * radius) return null;
  let sloping = null;
  for (let attempt = 0; attempt < 2 * TRIES - 1; attempt++) {
    const side = attempt % 2 === 1 ? 1 : -1;
    const aside = side * Math.ceil(attempt / 2) * (2 * radius + SIDE_GAP);
    const at = clamp(x + aside, radius, width - radius);
    const surface = surfaceId === null ? surfaceBelow(place, at, radius, height) : surfaceById(place.scene, surfaceId);
    if (!surface?.active) continue;
    if (surfaceId !== null && (at < surface.x || at > surface.x + surface.width)) continue;
    const floor = floorAt(surface, at, radius);
    if (!isFree(place, surface, at, floor, radius, height)) continue;
    const spot = { x: at, floor, surface };
    const drop = [-HALF_WIDTH, HALF_WIDTH].map((side) => floorAt(surface, at + side * radius, radius) - floor);
    if (drop.every((px) => Math.abs(px) <= level * radius)) return spot;
    sloping ??= spot;
  }
  return sloping;
}

/** The highest surface at this x where all of it is on screen, or else the highest one that is on screen itself. */
function surfaceBelow(place: Placing, x: number, radius: number, height: number): Surface | null {
  let found: Surface | null = null;
  let whole: Surface | null = null;
  for (const surface of place.scene.surfaces) {
    if (!surface.active || x < surface.x || x > surface.x + surface.width) continue;
    if (surface.y <= place.top) continue;
    if (!found || surface.y < found.y) found = surface;
    if (floorAt(surface, x, radius) - height < place.top) continue;
    if (!whole || surface.y < whole.y) whole = surface;
  }
  return whole ?? found ?? place.scene.surfaces.find((surface) => surface.kind === 'ground') ?? null;
}

/** World y of what a ball would stand on: the snow, or the bare element. */
function floorAt(surface: Surface, x: number, radius: number): number {
  const across = x - surface.x;
  const isBeside = across < 0 || across > surface.width;
  const face = isBeside ? Infinity : surface.y + roundedTop(surface.width, surface.radius, across);
  if (!surface.field) return face;
  const line = supportAt(surface, columnAt(surface, x), sinkOf(radius));
  return Math.min(face, line);
}

function isFree(place: Placing, on: Surface, x: number, floor: number, radius: number, height: number): boolean {
  const top = floor - height;
  for (const ball of place.balls.list) {
    const beside = Math.abs(ball.x - x) >= ball.radius + radius;
    if (!beside && ball.y + ball.radius > top && ball.y - ball.radius < floor) return false;
  }
  for (const surface of place.scene.surfaces) {
    if (surface === on || !surface.active) continue;
    for (let y = floor - radius; y >= top + radius - 0.5; y -= radius) {
      if (closestOnRounded(surface, surface.radius, x, y).distance < radius - 0.5) return false;
    }
  }
  return true;
}
