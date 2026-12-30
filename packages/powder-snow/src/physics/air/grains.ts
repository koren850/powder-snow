/** Crumbs: snow in flight. They ride the wind, fall, and land again with all of their area. */
import { chanceOf, clamp } from '../../math';
import { GRAIN, GRAVITY, STEP } from '../../model';
import { closestOnRounded, roundedTop } from '../../geometry';
import type { Air, Ball, Grains, Ledger, Scene, Settings, Surface } from '../../model';
import { driftRoom, isBlowing } from '../../snow/drift';
import { addSnow, restingX } from '../../snow/add-and-take';
import { LIP, columnAt, columnTop, topAt } from '../../snow/field';
import { emitGrain, removeGrain } from './grain-store';
import { clearanceOf, rollLump, stepLying } from './lumps';
import { stepPatch } from './patches';
import { goOn, spinOf } from './pieces';

export { createGrains, emitGrain } from './grain-store';

const RESPONSE_TIME = 0.6; // s to take up the air's speed: a crumb is heavier than a flake
const FINE_AREA = 10; // px²; a grain of this size takes RESPONSE_TIME, a finer one follows the air sooner
const ROUNDING_REST = 1e-6; // px²; what addSnow can leave over from rounding, not from lack of room
const LANDING_SPREAD = 6; // px to each side, so a crumb leaves a low patch and not a spike
const CLEAR = 0.01; // px off a side that a crumb is put out at: rounded, right at it could be inside again
const INTO_A_FACE = 6; // px below the top of the snow it meets: it came from the side, not from above
const WALL_SCATTER = 0.2; // of its speed into a side of the page that a crumb leaves with along it, at most
const SIDE_REBOUND = 0.2; // of its speed into the side of an element that a crumb comes off it with, at most
const ROUND_A_BALL = 45; // px to each side, past what the largest ball covers
const STILL_AT_A_FACE = 24; // px in front of a side that the wind blows against, where the air is held up
const SLIDE_SPREAD = 0.45; // of SLIDE_SPEED, by which some crumbs slide more slowly
const NO_ROOM = 4; // px between an element and the bottom of the page in which no crumb can lie
const HOP_COUNTS = 0.2; // of a turn: so many hops that a crumb which finds no room among balls has long left a normal heap
const HOP_SPEED = 60; // px/s upwards when a crumb finds no room where it came down
const SLIDE_SPEED = 100; // px/s; crumbs slide off things that hold no snow at this or less
const MOST_TURNS = 5; // times that what stands beside a bare element may turn a crumb back on it, before it is given up
const BALL_DRAG = 0.6; // share of its speed along a ball that a crumb keeps on striking it: snow on snow grips
const BALL_REBOUND = 0.3; // of the speed into it: a small splash back, far from a bounce
const STRUCK = 300; // px/s into a ball from which each crumb comes off in its own way, up to twice as fast
const SLIP_SPEED = 45; // px/s against a ball under which a crumb no longer glances off it,
// or this many times the speed that weight and wind give it in a step: pressed against a ball, a crumb is never slower
// than 1.5 times that, and under a heavy gravity or in a gale it would hang there for ever.
const SLIP_PUSH = 1.8;
const SLIP_IN = 1.5; // px inside the outline, past the half px of slack that still counts as outside

/** How snow that leaves the ground breaks up: into crumbs of about `piece` px², at most `most` of them. */
export interface Spray {
  piece: number;
  most: number;
  lift: number; // px/s upwards, halved or tripled by chance
  slowest: number; // shares of the given sideways speed
  fastest: number;
  kind?: number; // one of GRAIN, spray unless given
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
  { piece, most, lift, slowest, fastest, kind }: Spray,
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
    emitGrain(grains, at, y - JITTER * random(), speed, -up, share, kind);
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
  const blowing = isBlowing(air, settings);
  // Blown onto a ground drift that can stand no higher, snow carries on off the page. Snow from a box would
  // otherwise pile up in its lee for as long as the storm lasts.
  const full = (surface: Surface, i: number): boolean => {
    const column = columnAt(surface, grains.x[i]!);
    if (!blowing || surface.kind !== 'ground' || column < 0 || driftRoom(surface.field!, column) > 0) return false;
    leaveWorld(grains, i, ledger);
    return true;
  };
  // Backwards, because removing a crumb moves the last one into its place.
  for (let i = grains.count - 1; i >= 0; i--) {
    const kind = grains.kind[i]!;
    grains.previousX[i] = grains.x[i]!;
    grains.previousY[i] = grains.y[i]!;
    if (kind === GRAIN.patch) {
      stepPatch(grains, i, dt, scene);
      continue;
    }
    if (kind === GRAIN.lying) {
      stepLying(grains, i, dt, scene, settings.steepness);
      if (grains.area[i]! <= 0) removeGrain(grains, i);
      continue;
    }
    const time = goOn(grains, i, dt, scene);
    if (time <= 0) continue;
    const x = grains.x[i]!;
    const y = grains.y[i]!;
    // The air's grip on a piece of snow goes as its face over its weight: less the wider it is.
    const own = kind === GRAIN.spray ? blend : blend * clamp(Math.sqrt(FINE_AREA / grains.area[i]!), 0.25, 2);
    const wind = air.speedAt(x, y);
    const held = scene.surfaces.some((surface) => isHeldUp(surface, x, y, wind));
    const pushX = ((held ? 0 : wind) - grains.vx[i]!) * own;
    const pushY = fall - grains.vy[i]! * own;
    grains.vx[i] = grains.vx[i]! + pushX;
    grains.vy[i] = grains.vy[i]! + pushY;
    grains.x[i] = x + grains.vx[i]! * time;
    grains.y[i] = y + grains.vy[i]! * time;
    keepBetweenWalls(grains, i, scene.width);
    meetBalls(grains, i, balls, x, y, Math.max(SLIP_SPEED, SLIP_PUSH * Math.hypot(pushX, pushY)));

    // One at the side of the page is in the gap beside an element that ends there, and falls through it. Caught by the
    // snow that hangs past that end, it would slide off again for ever.
    // The width is rounded as places of crumbs are, or none would ever be at the right side.
    const atSide = grains.x[i]! <= 0 || grains.x[i]! >= Math.fround(scene.width);
    const lip = atSide ? 0 : LIP;
    const touched = scene.surfaces.find((surface) => touch(grains, i, surface, x, y, lip, settings, full)); // one at most
    // Pushed out of an element with no room under it, a crumb would hop back up into it for ever. It is out of sight.
    if (touched && touched.kind !== 'ground' && grains.y[i]! > scene.height - NO_ROOM && reachesDown(touched, scene)) {
      leaveWorld(grains, i, ledger);
    }
    // What goes on past the side of the page has no end there to slide off a solid, or to come out from under it: the
    // crumb goes on out of the world.
    const past = atSide && touched && (touched.kind === 'solid' || grains.y[i]! >= touched.y + touched.height - 1);
    // Nor is there one between two walls on a bare element, or room where balls fill a narrow page.
    if (past || (touched && grains.age[i]! > MOST_TURNS)) {
      leaveWorld(grains, i, ledger);
    }
    if (!touched) grains.turn[i] = grains.turn[i]! + spinOf(grains.area[i]!) * time;
    if (grains.area[i]! <= 0) {
      removeGrain(grains, i); // all of it has landed
    } else if (grains.y[i]! > scene.height) {
      ledger.lost += grains.area[i]!;
      removeGrain(grains, i);
    }
  }
}

/** Books the snow of crumb `i` as lost. It is left with area 0, to be removed. */
function leaveWorld(grains: Grains, i: number, ledger: Ledger): void {
  ledger.lost += grains.area[i]!;
  grains.area[i] = 0;
}

/** Whether the element comes down to the bottom of the page, or nearly. */
function reachesDown(surface: Surface, scene: Scene): boolean {
  return surface.y + surface.height > scene.height - NO_ROOM;
}

/**
 * Whether the wind blows straight at a side of this element close by, which stops it there. Without that, crumbs that
 * dropped off the windward end were blown back into it, to drop off again, as a clump that never came down.
 */
function isHeldUp(surface: Surface, x: number, y: number, wind: number): boolean {
  const { field, kind, active } = surface;
  if (wind === 0 || !active || !field || kind === 'ground' || y > surface.y + surface.height) return false;
  const ahead = wind > 0 ? surface.x - x : x - surface.x - surface.width;
  if (ahead < -LIP || ahead > STILL_AT_A_FACE) return false;
  return y > columnTop(surface, wind > 0 ? 0 : field.columns - 1);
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
  lip: number,
  settings: Settings,
  full: (surface: Surface, i: number) => boolean,
): boolean {
  const x = grains.x[i]!;
  const y = grains.y[i]!;
  // One that slides in from a neighbour misses the snow that hangs past the end between the two. That would fall back
  // onto the neighbour with it, for ever.
  const speed = grains.vx[i]!;
  const slidesIn = Math.abs(speed) <= SLIDE_SPEED && Math.abs(speed) > SLIDE_SPEED / 2;
  const leftLip = slidesIn && speed > 0 ? 0 : lip;
  const rightLip = slidesIn && speed < 0 ? 0 : lip;
  const beside = surface.kind !== 'ground' && (x <= surface.x - leftLip || x >= surface.x + surface.width + rightLip);
  if (!surface.active || beside) return false;
  const face = surface.y + roundedTop(surface.width, surface.radius, x - surface.x);
  const fromAbove = fromY <= face + 1;

  if (surface.field) {
    const top = topAt(surface, x);
    if (fromAbove && grains.vy[i]! >= 0 && y >= top - clearanceOf(grains, i, surface)) {
      // Spray that flies into the face of a bank drops at its foot; laid where it struck, it would build a knob.
      const intoFace = grains.kind[i] === GRAIN.spray && fromY > top + INTO_A_FACE && columnAt(surface, fromX) >= 0;
      if (intoFace) grains.x[i] = fromX;
      if (full(surface, i)) return true;
      // Snow that landed just before it has risen over it. It rides up on top and lands next, or the first crumbs of a
      // burst would make all the others land at once, and the snow under them shoot up.
      if (grains.kind[i] === GRAIN.fine && fromY > topAt(surface, fromX) + 1) {
        grains.y[i] = top - 1;
        grains.vy[i] = -HOP_SPEED;
        return true;
      }
      if (grains.kind[i] === GRAIN.lump) rollLump(grains, i, surface, STEP);
      else land(grains, i, surface, intoFace ? topAt(surface, fromX) : top, settings.steepness);
      return true;
    }
  }
  const within = x > surface.x && x < surface.x + surface.width;
  if (surface.kind === 'ground' || !within || y <= face || y >= surface.y + surface.height) return false;

  // Of this one, or of the one before it in a row: it has fallen for two steps at most, the second where it was stopped.
  const wasOnTop = fromAbove && fromY > face - 1 && grains.vy[i]! < 2.5 * GRAVITY * settings.gravity * STEP;
  if (!wasOnTop && (fromX <= surface.x || fromX >= surface.x + surface.width)) {
    grains.x[i] = fromX <= surface.x ? surface.x - CLEAR : surface.x + surface.width + CLEAR; // it flew into a side
    // Stopped dead, all that struck it would come down it as one straight line.
    grains.vx[i] = -SIDE_REBOUND * grains.vx[i]! * chanceOf(grains.area[i]!);
  } else if (fromAbove) {
    slideOff(grains, i, surface, face, wasOnTop);
  } else if (fromY >= surface.y + surface.height) {
    grains.y[i] = fromY; // it rose into the underside
    grains.vy[i] = 0;
  } else {
    // Already inside, as when an element moves or appears over it: out by the nearest way, or it would hang there.
    const out = outsideOne(surface, x, y);
    grains.x[i] = out.x;
    grains.y[i] = out.y;
    // Under a low element there may be no room for it either: it is squeezed out at the nearer end.
    const outwards = x < surface.x + surface.width / 2 ? -HOP_SPEED : HOP_SPEED;
    grains.vx[i] = out.below ? outwards : 0;
    grains.vy[i] = 0;
  }
  return true;
}

/** Only a solid needs it: crumb `i` is on it, where no snow can lie, and goes to the nearer end. */
function slideOff(grains: Grains, i: number, surface: Surface, face: number, wasOnTop: boolean): void {
  const nearer = grains.x[i]! < surface.x + surface.width / 2 ? -1 : 1;
  const speed = grains.vx[i]!;
  // Once under way it keeps going: in a row, the nearer end of the next element is the one it has just come over. What a
  // taller one beside this has stopped turns round.
  const stopped = wasOnTop && Math.abs(speed) < SLIDE_SPEED / 2;
  if (stopped) grains.age[i] = grains.age[i]! + 1;
  const way = stopped ? -nearer : wasOnTop ? Math.sign(speed) : nearer;
  grains.y[i] = face;
  grains.vy[i] = 0;
  // Each at a pace of its own, or they would drop off the end one after another down the same line.
  grains.vx[i] = way * SLIDE_SPEED * (1 - SLIDE_SPREAD * chanceOf(grains.area[i]!));
}

function outsideOne(surface: Surface, x: number, y: number): { x: number; y: number; below: boolean } {
  const { normalX, normalY, distance } = closestOnRounded(surface, surface.radius, x, y);
  const out = Math.max(0, -distance) + CLEAR;
  return { x: x + normalX * out, y: y + normalY * out, below: normalY > 0 };
}

/**
 * Stops crumb `i`, which has just flown from (fromX, fromY), at the outline of a ball it flew into from outside, so
 * that it glances off and slides round. One that started inside, as snow a rolling ball throws up can, flies out.
 */
function meetBalls(
  grains: Grains,
  i: number,
  balls: readonly Ball[],
  fromX: number,
  fromY: number,
  slipSpeed: number,
): void {
  for (const ball of balls) {
    // Seen from the ball: one that sways or falls into a crumb meets it as surely as the other way round.
    const startX = fromX - ball.previousX;
    const startY = fromY - ball.previousY;
    const moveX = grains.x[i]! - ball.x - startX;
    const moveY = grains.y[i]! - ball.y - startY;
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
    // In step, all that a fast ball strikes at once would fly before it as an arc.
    const own = into < -STRUCK ? 2 * chanceOf(grains.area[i]!) : 1;
    const off = into * (BALL_DRAG + BALL_REBOUND * own);
    grains.vx[i] = ball.vx + speedX * BALL_DRAG - off * normalX;
    grains.vy[i] = ball.vy + speedY * BALL_DRAG - off * normalY;
    // A crumb this slow would hang balanced on a crown, or in the neck between two balls. It slips past in front
    // instead: put just inside the outline, it is no longer flying in from outside, so this ball lets it fall.
    if (Math.hypot(grains.vx[i]! - ball.vx, grains.vy[i]! - ball.vy) < slipSpeed) {
      grains.x[i] = ball.x + normalX * (radius - SLIP_IN);
      grains.y[i] = ball.y + normalY * (radius - SLIP_IN);
    }
    return;
  }
}

function land(grains: Grains, i: number, surface: Surface, top: number, steepness: number): void {
  const x = restingX(surface, grains.x[i]!, steepness);
  const dense = grains.kind[i] !== GRAIN.spray; // it was part of a ball
  let left = addSnow(surface, x, grains.area[i]!, LANDING_SPREAD, dense);
  // Only a crumb that has hopped already comes down this slowly. Balls around it leave no room, and it could hop
  // among them for ever: it goes to their feet instead.
  if (left >= ROUNDING_REST && grains.vy[i]! < HOP_SPEED * 1.5) left = addSnow(surface, x, left, ROUND_A_BALL, dense);
  grains.area[i] = left < ROUNDING_REST ? 0 : left;
  if (left < ROUNDING_REST) return;
  // Something is in the way of the rest: hop aside and try again elsewhere.
  grains.age[i] = grains.age[i]! + HOP_COUNTS;
  grains.y[i] = top - 1;
  grains.vy[i] = -HOP_SPEED;
  grains.vx[i] = i % 2 === 0 ? HOP_SPEED : -HOP_SPEED;
}

function keepBetweenWalls(grains: Grains, i: number, width: number): void {
  const x = grains.x[i]!;
  if (x >= 0 && x <= width) return;
  grains.x[i] = x < 0 ? 0 : width;
  // Thrown back, it would circle between the wall and an element beside it. Stopped dead, all that hit the wall would
  // come down it in step, as one straight line. Only as it arrives: a gale that holds it there would hold it up too.
  if (grains.x[i] !== grains.previousX[i])
    grains.vy[i] = grains.vy[i]! + WALL_SCATTER * Math.abs(grains.vx[i]!) * (2 * chanceOf(grains.area[i]!) - 1);
  grains.vx[i] = 0;
}
