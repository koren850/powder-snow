/** Crumbs: snow in flight. They ride the wind, fall, and land again with all of their area. */
import { clamp } from '../../math';
import { GRAVITY } from '../../model';
import { closestOnRounded, roundedTop } from '../../geometry';
import type { Air, Ball, Grains, Ledger, Scene, Settings, Surface } from '../../model';
import { driftRoom, DRIFTING_WIND } from '../../snow/drift';
import { addSnow, columnAt, LIP, topAt } from '../../snow/field';

const RESPONSE_TIME = 0.6; // s to take up the air's speed: a crumb is heavier than a flake
const ROUNDING_REST = 1e-6; // px²; what addSnow can leave over from rounding, not from lack of room
const LANDING_SPREAD = 6; // px to each side, so a crumb leaves a low patch and not a spike
const ROUND_A_BALL = 45; // px to each side, past what the largest ball covers
const HOP_SPEED = 60; // px/s upwards when a crumb finds no room where it came down
const SLIDE_SPEED = 60; // px/s; crumbs slide off things that hold no snow
const BALL_DRAG = 0.6; // share of its speed along a ball that a crumb keeps on striking it: snow on snow grips
const BALL_REBOUND = 0.3; // of the speed into it: a small splash back, far from a bounce
const SLIP_SPEED = 45; // px/s against a ball under which a crumb no longer glances off it
const SLIP_IN = 1.5; // px inside the outline, past the half px of slack that still counts as outside

export function createGrains(capacity: number): Grains {
  return {
    count: 0,
    x: new Float32Array(capacity),
    y: new Float32Array(capacity),
    vx: new Float32Array(capacity),
    vy: new Float32Array(capacity),
    area: new Float32Array(capacity),
  };
}

export function emitGrain(grains: Grains, x: number, y: number, vx: number, vy: number, area: number): void {
  if (area <= 0) return;
  if (grains.count === grains.x.length) {
    // No free place: the nearest crumb takes the snow along, so none is lost and it stays close by.
    const i = nearest(grains, x, y);
    grains.area[i] = grains.area[i]! + area;
    return;
  }
  const i = grains.count++;
  grains.x[i] = x;
  grains.y[i] = y;
  grains.vx[i] = vx;
  grains.vy[i] = vy;
  grains.area[i] = area;
}

/** How snow that leaves the ground breaks up: into crumbs of about `piece` px², at most `most` of them. */
export interface Spray {
  piece: number;
  most: number;
  lift: number; // px/s upwards, halved or tripled by chance
  slowest: number; // shares of the given sideways speed
  fastest: number;
}

const JITTER = 4; // px around the spot it left from
const SMALLEST_BIT = 0.4; // of an even share
const BIT_SPREAD = 1.5; // so that bits average an even share, and the largest is under two

/** Without chance, snow leaving one spot every few steps would draw a dotted line through the air. */
export function sprayGrains(
  grains: Grains,
  random: () => number,
  x: number,
  y: number,
  area: number,
  vx: number,
  { piece, most, lift, slowest, fastest }: Spray,
): void {
  let left = area;
  for (let pieces = clamp(Math.ceil(area / piece), 1, most); pieces > 0; pieces--) {
    // Snow breaks into many small bits, which fly fast, and a few large ones. The last takes what is left.
    const lightness = random();
    const share = pieces === 1 ? left : (left / pieces) * (SMALLEST_BIT + BIT_SPREAD * (1 - lightness) ** 1.5);
    left -= share;
    const speed = vx * (slowest + (fastest - slowest) * lightness);
    const up = lift * (0.5 + 2.5 * random() * random());
    const at = x + JITTER * (2 * random() - 1);
    emitGrain(grains, at, y - JITTER * random(), speed, -up, share);
  }
}

export function stepGrains(
  grains: Grains,
  dt: number,
  air: Air,
  scene: Scene,
  settings: Settings,
  ledger: Ledger,
  balls: readonly Ball[] = [],
): void {
  // Air drag couples a crumb to the wind, so with no air (airDrag 0) it flies freely.
  const blend = 1 - Math.exp((-dt * settings.airDrag) / RESPONSE_TIME);
  const fall = GRAVITY * settings.gravity * dt;
  const blowing = settings.drift > 0 && (settings.storm > 0 || Math.abs(settings.wind) > DRIFTING_WIND);
  // Blown onto a ground drift that can stand no higher, snow carries on off the page. Snow from a box would
  // otherwise pile up in its lee for as long as the storm lasts.
  const full = (surface: Surface, i: number): boolean => {
    const column = columnAt(surface, grains.x[i]!);
    if (!blowing || surface.kind !== 'ground' || column < 0 || driftRoom(surface.field!, column) > 0) return false;
    ledger.lost += grains.area[i]!;
    grains.area[i] = 0;
    return true;
  };
  // Backwards, because removing a crumb moves the last one into its place.
  for (let i = grains.count - 1; i >= 0; i--) {
    const x = grains.x[i]!;
    const y = grains.y[i]!;
    grains.vx[i] = grains.vx[i]! + (air.speedAt(x, y) - grains.vx[i]!) * blend;
    grains.vy[i] = grains.vy[i]! * (1 - blend) + fall;
    grains.x[i] = x + grains.vx[i]! * dt;
    grains.y[i] = y + grains.vy[i]! * dt;
    keepBetweenWalls(grains, i, scene.width);
    meetBalls(grains, i, balls, x, y);

    for (const surface of scene.surfaces) {
      if (touch(grains, i, surface, x, y, full)) break; // one thing per step
    }
    if (grains.area[i]! <= 0) {
      remove(grains, i); // all of it has landed
    } else if (grains.y[i]! > scene.height) {
      ledger.lost += grains.area[i]!;
      remove(grains, i);
    }
  }
}

/**
 * Lets crumb `i`, which was at (fromX, fromY), meet one surface. Returns true if they touched. A crumb that has
 * given away all its snow is left with area 0.
 */
function touch(
  grains: Grains,
  i: number,
  surface: Surface,
  fromX: number,
  fromY: number,
  full: (surface: Surface, i: number) => boolean,
): boolean {
  const x = grains.x[i]!;
  const y = grains.y[i]!;
  if (!surface.active || x < surface.x - LIP || x > surface.x + surface.width + LIP) return false;
  const face = surface.y + roundedTop(surface.width, surface.radius, x - surface.x);
  const fromAbove = fromY <= face + 1;

  if (surface.field) {
    const top = topAt(surface, x);
    if (fromAbove && grains.vy[i]! >= 0 && y >= top) {
      if (!full(surface, i)) land(grains, i, surface, top);
      return true;
    }
  }
  const within = x > surface.x && x < surface.x + surface.width;
  if (surface.kind === 'ground' || !within || y <= face || y >= surface.y + surface.height) return false;

  if (fromX <= surface.x || fromX >= surface.x + surface.width) {
    grains.x[i] = fromX <= surface.x ? surface.x : surface.x + surface.width; // it flew into a side
    grains.vx[i] = 0;
  } else if (fromAbove) {
    grains.y[i] = face; // only a solid gets here: it came down where no snow can lie
    grains.vy[i] = 0;
    grains.vx[i] = x < surface.x + surface.width / 2 ? -SLIDE_SPEED : SLIDE_SPEED;
  } else if (fromY >= surface.y + surface.height) {
    grains.y[i] = fromY; // it rose into the underside
    grains.vy[i] = 0;
  } else {
    // Already inside, as when an element moves or appears over it: out by the nearest way, or it would hang there.
    const out = outsideOne(surface, x, y);
    grains.x[i] = out.x;
    grains.y[i] = out.y;
    grains.vx[i] = 0;
    grains.vy[i] = 0;
  }
  return true;
}

function outsideOne(surface: Surface, x: number, y: number): { x: number; y: number } {
  const { normalX, normalY, distance } = closestOnRounded(surface, surface.radius, x, y);
  return distance < 0 ? { x: x - normalX * distance, y: y - normalY * distance } : { x, y };
}

/**
 * Stops crumb `i`, which has just flown from (fromX, fromY), at the outline of a ball it flew into from outside, so
 * that it glances off and slides round. One that started inside, as snow a rolling ball throws up can, flies out.
 */
function meetBalls(grains: Grains, i: number, balls: readonly Ball[], fromX: number, fromY: number): void {
  for (const ball of balls) {
    const startX = fromX - ball.x;
    const startY = fromY - ball.y;
    const moveX = grains.x[i]! - fromX;
    const moveY = grains.y[i]! - fromY;
    const radius = ball.radius;
    // Most balls are nowhere near, which is cheap to tell.
    if (Math.abs(startX) > radius + Math.abs(moveX) || Math.abs(startY) > radius + Math.abs(moveY)) continue;
    const outside = startX * startX + startY * startY - radius * radius;
    if (outside < -radius) continue; // about half a px of slack, for one already sliding on it
    // The first point of this step's path that is on the outline, so that a fast crumb does not jump through.
    const approach = startX * moveX + startY * moveY;
    const length = moveX * moveX + moveY * moveY;
    const root = approach * approach - length * outside;
    if (approach >= 0 || root < 0) continue;
    const along = Math.max(0, (-approach - Math.sqrt(root)) / length);
    if (along > 1) continue;

    const hitX = startX + moveX * along;
    const hitY = startY + moveY * along;
    // Snow that finds no room under a ball hops. Met from below at that pace it passes in front, or the ball would
    // toss it back for ever.
    if (hitY > 0 && Math.hypot(grains.vx[i]!, grains.vy[i]!) < HOP_SPEED * 2) continue;
    const distance = Math.hypot(hitX, hitY) || 1;
    const normalX = hitX / distance;
    const normalY = hitY / distance;
    grains.x[i] = ball.x + normalX * radius;
    grains.y[i] = ball.y + normalY * radius;
    const speedX = grains.vx[i]! - ball.vx;
    const speedY = grains.vy[i]! - ball.vy;
    const into = Math.min(0, speedX * normalX + speedY * normalY);
    const off = into * (BALL_DRAG + BALL_REBOUND);
    grains.vx[i] = ball.vx + speedX * BALL_DRAG - off * normalX;
    grains.vy[i] = ball.vy + speedY * BALL_DRAG - off * normalY;
    // A crumb this slow would hang balanced on a crown, or in the neck between two balls. It slips past in front
    // instead: put just inside the outline, it is no longer flying in from outside, so this ball lets it fall.
    if (Math.hypot(grains.vx[i]! - ball.vx, grains.vy[i]! - ball.vy) < SLIP_SPEED) {
      grains.x[i] = ball.x + normalX * (radius - SLIP_IN);
      grains.y[i] = ball.y + normalY * (radius - SLIP_IN);
    }
    return;
  }
}

function land(grains: Grains, i: number, surface: Surface, top: number): void {
  let left = addSnow(surface, grains.x[i]!, grains.area[i]!, LANDING_SPREAD);
  // Only a crumb that has hopped already comes down this slowly. Balls around it leave no room, and it could hop
  // among them for ever: it goes to their feet instead.
  if (left >= ROUNDING_REST && grains.vy[i]! < HOP_SPEED * 1.5)
    left = addSnow(surface, grains.x[i]!, left, ROUND_A_BALL);
  grains.area[i] = left < ROUNDING_REST ? 0 : left;
  if (left < ROUNDING_REST) return;
  // Something is in the way of the rest: hop aside and try again elsewhere.
  grains.y[i] = top - 1;
  grains.vy[i] = -HOP_SPEED;
  grains.vx[i] = i % 2 === 0 ? HOP_SPEED : -HOP_SPEED;
}

function keepBetweenWalls(grains: Grains, i: number, width: number): void {
  const x = grains.x[i]!;
  if (x >= 0 && x <= width) return;
  grains.x[i] = x < 0 ? 0 : width;
  grains.vx[i] = 0;
}

function remove(grains: Grains, i: number): void {
  const last = --grains.count;
  grains.x[i] = grains.x[last]!;
  grains.y[i] = grains.y[last]!;
  grains.vx[i] = grains.vx[last]!;
  grains.vy[i] = grains.vy[last]!;
  grains.area[i] = grains.area[last]!;
}

function nearest(grains: Grains, x: number, y: number): number {
  let best = 0;
  let bestDistance = Infinity;
  for (let i = 0; i < grains.count; i++) {
    const distance = (grains.x[i]! - x) ** 2 + (grains.y[i]! - y) ** 2;
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  }
  return best;
}
