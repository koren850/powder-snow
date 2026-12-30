/** Where the pointer finds snow, and taking it up into a ball. */
import { areaForRadius, radiusForArea, roundedTop } from '../geometry';
import { CELL, type Ball, type Scene, type Surface } from '../model';
import { setBallArea } from '../physics/ball';
import { slipBehind } from '../physics/shove';
import { takeNear } from '../snow/add-and-take';
import { columnAt, topAt } from '../snow/field';
import type { HandContext } from './hand';

export const SNOW_REACH = 6; // px: a press this close to snow takes it
const MIN_DEPTH = 0.5; // px: thinner snow looks like bare surface
const SEED_RADIUS = 3; // px: the smallest ball, which a press starts with
const GATHER_RATE = 900; // px² of snow a second into a ball that is held still
const GATHER_REACH = 8; // px around the ball that it gathers from

/** The surface whose snow is within `reach` px of (x, y). */
export function snowAt(scene: Scene, x: number, y: number, reach: number): Surface | null {
  for (const surface of scene.surfaces) {
    const field = surface.field;
    if (!surface.active || !field) continue;
    for (let at = x - reach; at <= x + reach; at += CELL) {
      const column = columnAt(surface, at);
      if (column < 0 || field.depth[column]! < MIN_DEPTH) continue;
      const bare = surface.y + field.base[column]!;
      if (y >= topAt(surface, at) - reach && y <= bare + SNOW_REACH) return surface;
    }
  }
  return null;
}

/** Starts a small ball from the snow at (x, y). */
export function scoop({ scene, balls }: HandContext, x: number, y: number, reach: number): Ball | null {
  const surface = snowAt(scene, x, y, reach);
  if (!surface) return null;
  const area = takeNear(surface, x, reach, areaForRadius(SEED_RADIUS));
  if (area <= 0) return null;
  const bare = surface.y + roundedTop(surface.width, surface.radius, x - surface.x);
  const ball = balls.add(x, Math.min(y, bare - radiusForArea(area)), area);
  // Snow that lies in front of a box is rolled up in front of it, or the box would crush the ball.
  for (const box of scene.surfaces) if (box.active && box.kind === 'solid') slipBehind(box, [ball]);
  return ball;
}

/** A ball held still soaks up the snow around it. */
export function gather({ scene, settings }: HandContext, ball: Ball, dt: number): void {
  // Holding still must never make a ball so big that it collapses.
  let wanted = Math.min(GATHER_RATE * dt, areaForRadius(settings.maxRadius) - ball.area);
  // From beside the ball, not from under it, or one held still would dig the snow out below itself and hang there.
  const beside = ball.radius + GATHER_REACH / 2;
  let gathered = 0;
  for (const surface of scene.surfaces) {
    if (wanted <= 0) break;
    if (!isNear(surface, ball)) continue;
    let taken = takeNear(surface, ball.x - beside, GATHER_REACH, wanted / 2);
    taken += takeNear(surface, ball.x + beside, GATHER_REACH, wanted - taken);
    wanted -= taken;
    gathered += taken;
  }
  if (gathered > 0) setBallArea(ball, ball.area + gathered);
}

/** Whether a held ball is down among this surface's snow, or just above it. */
function isNear(surface: Surface, ball: Ball): boolean {
  if (!surface.active || !surface.field) return false;
  const bare = surface.y + roundedTop(surface.width, surface.radius, ball.x - surface.x);
  if (ball.y - ball.radius > bare + GATHER_REACH) return false;
  // Any snow beside the ball counts: it may already have emptied the spot right under itself.
  const reach = ball.radius + GATHER_REACH;
  for (let x = ball.x - reach; x <= ball.x + reach; x += CELL) {
    if (ball.y + ball.radius >= topAt(surface, x) - GATHER_REACH) return true;
  }
  return false;
}
